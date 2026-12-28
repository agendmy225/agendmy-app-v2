# Cloud Functions for Firebase — AgendMy
# Região: southamerica-east1
# Python Firebase Functions v2

from firebase_functions import firestore_fn, scheduler_fn, options
from firebase_admin import initialize_app, firestore, messaging
from datetime import datetime, timedelta, timezone
import logging

initialize_app()
options.set_global_options(region="southamerica-east1", max_instances=10)
logging.basicConfig(level=logging.INFO)


# ─── Helper: buscar tokens FCM de um usuário ─────────────────────────────────

def get_user_tokens(db, user_id: str) -> list[str]:
    """Busca tokens FCM em users/{userId}/tokens (subcoleção)."""
    tokens_ref = db.collection("users").document(user_id).collection("tokens")
    return [doc.id for doc in tokens_ref.stream()]


def send_to_user(db, user_id: str, title: str, body: str, data: dict) -> int:
    """Envia notificação push para todos os tokens de um usuário. Retorna success_count."""
    tokens = get_user_tokens(db, user_id)
    if not tokens:
        logging.info(f"Nenhum token FCM para o usuário: {user_id}")
        return 0

    message = messaging.MulticastMessage(
        notification=messaging.Notification(title=title, body=body),
        android=messaging.AndroidConfig(
            priority="high",
            notification=messaging.AndroidNotification(
                channel_id="default",
                sound="default",
            ),
        ),
        apns=messaging.APNSConfig(
            payload=messaging.APNSPayload(
                aps=messaging.Aps(sound="default", badge=1)
            )
        ),
        data={k: str(v) for k, v in data.items()},
        tokens=tokens,
    )

    try:
        response = messaging.send_each_for_multicast(message)
        # Remover tokens inválidos automaticamente
        for idx, result in enumerate(response.responses):
            if not result.success:
                error_code = result.exception.code if result.exception else ""
                if error_code in ("messaging/invalid-registration-token",
                                  "messaging/registration-token-not-registered"):
                    invalid_token = tokens[idx]
                    db.collection("users").document(user_id).collection("tokens").document(invalid_token).delete()
                    logging.info(f"Token inválido removido: {invalid_token}")
        return response.success_count
    except Exception as e:
        logging.error(f"Erro ao enviar notificação: {e}")
        return 0


# ─── 1. Nova mensagem no chat ─────────────────────────────────────────────────

@firestore_fn.on_document_created(document="chats/{chatId}/messages/{messageId}")
def on_new_message(event: firestore_fn.Event[firestore_fn.DocumentSnapshot]) -> None:
    """Notifica o destinatário quando uma nova mensagem é enviada no chat."""
    try:
        message_data = event.data.to_dict()
        chat_id = event.params["chatId"]
        if not message_data:
            return

        db = firestore.client()

        chat_doc = db.collection("chats").document(chat_id).get()
        if not chat_doc.exists:
            return

        chat_data = chat_doc.to_dict() or {}
        sender_id = message_data.get("senderId", "")
        participants = chat_data.get("participants", [])

        recipient_id = next((p for p in participants if p != sender_id), None)
        if not recipient_id:
            return

        # Nome do remetente
        sender_doc = db.collection("users").document(sender_id).get()
        sender_name = "Alguém"
        if sender_doc.exists:
            sender_name = (sender_doc.to_dict() or {}).get("name", "Alguém")

        msg_text = message_data.get("text", "Nova mensagem")
        if len(msg_text) > 100:
            msg_text = msg_text[:97] + "..."

        count = send_to_user(
            db=db,
            user_id=recipient_id,
            title=f"💬 {sender_name}",
            body=msg_text,
            data={"chatId": chat_id, "screen": "Chat"},
        )
        logging.info(f"Notificação de chat enviada. Sucesso: {count}")

    except Exception as e:
        logging.error(f"Erro em on_new_message: {e}")


# ─── Agendamentos: quem recebe o aviso ────────────────────────────────────────

STAFF = ("professional", "owner")


def br_date(date_str: str) -> str:
    """2026-12-29 vira 29/12/2026."""
    parts = str(date_str or "").split("-")
    return "/".join(reversed(parts)) if len(parts) == 3 else str(date_str or "")


def business_and_team(db, appt: dict) -> tuple[dict, str, str]:
    """Estabelecimento, uid do dono e uid do profissional (vazio se ele não tem acesso)."""
    business_doc = db.collection("businesses").document(appt.get("businessId", "")).get()
    business = (business_doc.to_dict() or {}) if business_doc.exists else {}
    pro_uid = ""
    if appt.get("professionalId"):
        pro_doc = db.collection("professionals").document(appt["professionalId"]).get()
        pro = (pro_doc.to_dict() or {}) if pro_doc.exists else {}
        if pro.get("appAccess") is True:
            pro_uid = pro.get("accessUserId") or ""
    return business, business.get("ownerId", "") or "", pro_uid


def notify_team(db, owner_id: str, pro_uid: str, actor: str, title: str, body: str, appointment_id: str) -> None:
    """Avisa o dono e o profissional, menos quem fez a ação. Conta única recebe um aviso só."""
    done = {actor, ""}
    for uid, screen in ((owner_id, "AppointmentManagement"), (pro_uid, "ProfessionalAgenda")):
        if uid in done:
            continue
        done.add(uid)
        send_to_user(db=db, user_id=uid, title=title, body=body,
                     data={"appointmentId": appointment_id, "screen": screen})


# ─── 2. Mudança de status do agendamento ─────────────────────────────────────

STATUS_MESSAGES = {
    "confirmed": ("✅ Agendamento Confirmado!", "confirmado"),
    "cancelled": ("❌ Agendamento Cancelado", "cancelado"),
    "completed": ("⭐ Atendimento Concluído", "concluído"),
    "no_show":   ("⚠️ Falta Registrada", "marcado como falta"),
}


def handle_status_change(db, before: dict, after: dict, appointment_id: str) -> None:
    old_status = before.get("status", "")
    new_status = after.get("status", "")
    if old_status == new_status or new_status not in STATUS_MESSAGES:
        return
    # remarcado: a função avisosAgendamento já manda "Horário alterado"
    if any(before.get(k) != after.get(k) for k in ("date", "time", "professionalId")):
        return
    # a equipe desfez um "Concluído" ou "Não veio" marcado por engano
    if new_status == "confirmed" and old_status in ("completed", "no_show"):
        return
    client_id = after.get("clientId", "")
    if not client_id or not after.get("businessId"):
        return

    business, owner_id, pro_uid = business_and_team(db, after)
    when = f"{br_date(after.get('date', ''))} às {after.get('time', '')}"
    by_client = new_status == "cancelled" and after.get("cancelledBy") == "client"

    # no encaixe, clientId é de quem marcou (equipe), então não há cliente para avisar;
    # e quem cancelou a própria reserva não precisa ser avisado
    if after.get("createdBy") not in STAFF and not by_client:
        title, verb = STATUS_MESSAGES[new_status]
        send_to_user(
            db=db, user_id=client_id, title=title,
            body=f"Seu agendamento em {business.get('name', 'o estabelecimento')} ({when}) foi {verb}.",
            data={"appointmentId": appointment_id, "screen": "Appointments"},
        )

    if new_status == "cancelled":
        client_name = after.get("clientName", "Um cliente")
        service_name = after.get("serviceName", "serviço")
        body = (f"{client_name} cancelou {service_name} ({when})." if by_client
                else f"{service_name} de {client_name} ({when}) foi cancelado pela equipe.")
        actor = client_id if by_client else after.get("updatedBy", "") or ""
        notify_team(db, owner_id, pro_uid, actor, "❌ Agendamento Cancelado", body, appointment_id)


@firestore_fn.on_document_updated(document="appointments/{appointmentId}")
def on_appointment_update(event: firestore_fn.Event[firestore_fn.Change[firestore_fn.DocumentSnapshot]]) -> None:
    """Avisa o cliente e a equipe quando o status do agendamento muda."""
    try:
        handle_status_change(firestore.client(), event.data.before.to_dict() or {},
                             event.data.after.to_dict() or {}, event.params["appointmentId"])
    except Exception as e:
        logging.error(f"Erro em on_appointment_update: {e}")


# ─── 3. Novo agendamento criado ───────────────────────────────────────────────

def handle_created(db, data: dict, appointment_id: str) -> None:
    # pacote: um aviso só, na primeira sessão
    if not data.get("businessId") or int(data.get("sessionNumber") or 1) > 1:
        return
    _, owner_id, pro_uid = business_and_team(db, data)
    client_name = data.get("clientName", "Um cliente")
    service_name = data.get("serviceName", "serviço")
    when = f"{br_date(data.get('date', ''))} às {data.get('time', '')}"
    sessions = int(data.get("sessionCount") or 1)
    if sessions > 1:
        when = f"{when} (a primeira de {sessions} sessões)"
    if data.get("createdBy") in STAFF:
        notify_team(db, owner_id, pro_uid, data.get("clientId", ""), "📅 Novo Encaixe",
                    f"{client_name}: {service_name} em {when}.", appointment_id)
    else:
        notify_team(db, owner_id, pro_uid, "", "📅 Novo Agendamento",
                    f"{client_name} agendou {service_name} para {when}.", appointment_id)


@firestore_fn.on_document_created(document="appointments/{appointmentId}")
def on_appointment_created(event: firestore_fn.Event[firestore_fn.DocumentSnapshot]) -> None:
    """Avisa o dono e o profissional quando um agendamento é criado."""
    try:
        handle_created(firestore.client(), event.data.to_dict() or {}, event.params["appointmentId"])
    except Exception as e:
        logging.error(f"Erro em on_appointment_created: {e}")


# ─── 4. Lembrete automatico ───────────────────────────────────────────────────
# O lembrete agora e feito pela funcao lembretesAgendamento (Node), na pasta
# functions-agendamentos: avisa o cliente na vespera e 1h antes e o profissional 1h antes.
