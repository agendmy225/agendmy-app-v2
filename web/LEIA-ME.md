# AgendMy Web (PWA do cliente)

Versão web do AgendMy para clientes, instalável no Android e no iPhone.
Usa o mesmo Firebase do aplicativo (mesmo banco, login, regras e funções).
O código do aplicativo (src/, android/, ios/) não é usado nem alterado por esta pasta.

## Comandos (rodar dentro da pasta web)

    npm install          # primeira vez
    npm run dev          # testar no computador (http://localhost:5173)
    npm run build        # gera a pasta web/dist

## Publicar (rodar na raiz do projeto)

    firebase deploy --only hosting

Endereço: https://agendmy-b7ed5.web.app

## Configuração do Firebase

O arquivo web/.env tem a configuração do app Web registrado no Firebase.
Sem ele, o site usa a chave do Android como reserva.

## Links

- /                    início (cidade, mapa, filtros)
- /explorar            lista e mapa completos
- /e/ID                página do estabelecimento (link para compartilhar)
- /e/ID/agendar/SERV   agendar um serviço
- /agendamentos        agendamentos do cliente
- /conta               conta e instalar o app
- /conheca             página de apresentação para donos (conheca/index.html e src/conheca/: conheca.css e conheca.js, com os efeitos de rolagem)
