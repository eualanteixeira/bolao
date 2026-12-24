# Bolão Fácil

Aplicação web em português para organizar bolões privados de Mega-Sena. O organizador compartilha um convite, acompanha inscrições, confere comprovantes e publica o fechamento do grupo. Cada instalação usa seu próprio banco de dados.

**O sistema não movimenta dinheiro nem compra apostas.** O Pix é feito no aplicativo do banco. O organizador confere o extrato, registra as compras feitas fora da aplicação e cuida de eventuais repasses.

[Experimentar](#experimentar) · [Instalar no computador](#instalar-no-computador) · [Publicar em uma VPS](#publicar-em-uma-vps) · [Como usar](#como-usar) · [Dados e backups](#dados-e-backups) · [Desenvolvimento](#desenvolvimento)

## Experimentar

Instale [Git](https://git-scm.com/) e [Node.js](https://nodejs.org/) 24 ou superior, com npm. O projeto não exige instalação de pacotes via npm.

~~~
git clone https://github.com/eualanteixeira/bolao.git
cd bolao
node --version
npm run demo
~~~

O terminal mostra o endereço do painel, as credenciais de demonstração e o convite. Abra o painel no navegador e o convite em uma janela privada para experimentar os dois lados. A demonstração usa dados fictícios em memória e a porta 8788. Encerre com **Ctrl+C** para descartar a sessão. Evite inserir dados reais nesse modo.

## Instalar no computador

Na pasta clonada, execute:

~~~
npm start
~~~

1. Abra [http://127.0.0.1:8787](http://127.0.0.1:8787) no mesmo computador.
2. Selecione **Configurar primeiro acesso** e informe o código temporário exibido no terminal.
3. Cadastre o proprietário com nome, e-mail e senha de pelo menos 12 caracteres. Guarde a senha em local seguro.
4. Nos próximos acessos, use **Organizador**. Em **Ajustes**, personalize o nome do sistema.

Também há atalhos para Windows (Iniciar.cmd) e macOS (Iniciar.command). Mantenha o processo aberto durante o uso. Os dados ficam em **dados-locais/** e permanecem após reiniciar.

O endereço 127.0.0.1 só funciona no próprio aparelho. Para compartilhar convites com outras pessoas pela internet, publique a aplicação com HTTPS.

## Publicar em uma VPS

O exemplo usa um servidor Linux com Git, Docker Engine, Docker Compose v2, um domínio próprio e um proxy HTTPS. A imagem inclui Node.js 24. Você não precisa instalar Node.js no servidor para usar o código já compilado.

### 1. Preparar o ambiente

~~~
git clone https://github.com/eualanteixeira/bolao.git
cd bolao
cp env.exemplo .env
chmod 600 .env
~~~

Edite o arquivo **.env**. Substitua o domínio de exemplo pelo seu, sem protocolo ou barra final.

~~~dotenv
DOMINIO=bolao.exemplo.com.br
PORTA=8787
TUNNEL_TOKEN=
~~~

| Variável | Uso |
| --- | --- |
| DOMINIO | Nome público usado para validar o endereço e a origem das requisições. |
| PORTA | Porta local da VPS. Se mudar, ajuste também o proxy. |
| TUNNEL_TOKEN | Somente para o perfil opcional de túnel da Cloudflare. Mantenha em segredo. |

### 2. Iniciar a aplicação e a cópia diária

~~~
docker compose config --quiet
docker compose up -d --build bolao copia
docker compose ps
~~~

Aguarde o serviço **bolao** ficar saudável. O serviço **copia** inicia depois dele. O Compose publica a aplicação apenas em 127.0.0.1 na VPS. Mantenha a porta interna fora da internet.

### 3. Configurar o acesso público

Com Caddy instalado diretamente na VPS e recebendo conexões sem CDN, aponte o DNS do domínio para o servidor e acrescente este bloco ao Caddyfile existente, ajustando domínio e porta:

~~~caddyfile
bolao.exemplo.com.br {
    reverse_proxy 127.0.0.1:8787 {
        header_up CF-Connecting-IP {remote_host}
    }
}
~~~

Valide e recarregue a configuração do Caddy. Para emissão direta de certificados, confira DNS e acesso às portas 80 e 443. A aplicação usa o cabeçalho CF-Connecting-IP para limitar tentativas. Se o proxy receber tráfego direto, remova cabeçalhos enviados pelo cliente e defina esse valor com o IP de origem confiável. Se estiver atrás da Cloudflare, restrinja o acesso à origem aos proxies confiáveis ou use um túnel.

Como alternativa, configure o token no .env e a rota pública do Cloudflare Tunnel para **http://bolao:8787** na rede do Compose. Inicie com:

~~~
docker compose --profile tunel up -d --build
~~~

Veja [instalação detalhada na VPS](docs/INSTALAR-NA-VPS.md) para outras topologias. Quem clonou pelo Git pode pular a etapa de envio do ZIP.

### 4. Criar o proprietário e conferir a instalação

~~~
docker compose logs --tail=30 bolao
~~~

Consulte a saída em um terminal privado. No primeiro acesso, ela contém o código temporário. Abra o domínio HTTPS, configure o proprietário e entre pelo botão **Organizador**. O código muda a cada reinício até a criação da conta. Não publique a saída dos logs.

Verifique se o convite abre em outro aparelho, se o domínio continua em HTTPS e se os serviços aparecem ativos. Use somente dados fictícios em ambientes de teste.

> Cada instalação precisa do seu próprio armazenamento. O Compose usa o volume nomeado **bolao-facil-dados** e o projeto **bolao-facil**. Para hospedar instâncias independentes na mesma máquina, altere ambos os nomes, a porta e o domínio em cada instalação.

## Como usar

### Organizador

1. Em **Bolões**, crie um grupo e defina o prazo, a cota mínima opcional e os dados de recebimento. O modo empresarial permite informar empresa, filial e setor.
2. Escolha o tipo de chave Pix. Para celular, selecione o país e informe o número com DDD. Para CPF, CNPJ, e-mail ou chave aleatória, use o formato indicado no formulário.
3. Informe o titular, o banco recebedor e a UF e cidade do titular para habilitar o QR Code. O nome do banco serve para conferência. A validação local não confirma a titularidade bancária.
4. Copie o convite e envie apenas ao grupo autorizado. É possível trocar o link se necessário.
5. Em **Participações**, confira os dados, o comprovante e o crédito no extrato. A confirmação usa o valor declarado. O ID da transação é opcional. Revise avisos de duplicidade antes de confirmar.
6. Use **Calculadora** para planejar o orçamento e **Fechamento** para registrar compras, anexar comprovantes e consultar o resumo do grupo.
7. Em **Avaliações**, consulte notas e sugestões por bolão. Em **Ajustes**, gerencie colaboradores e consulte o histórico.

A lixeira do bolão exige confirmação digitada pelo proprietário. A exclusão remove os dados associados da aplicação. Cópias de segurança anteriores podem conservar esses dados.

### Participante

1. Abra o convite e escolha **Participar**. Confira o nome do grupo, o prazo e a cota mínima.
2. Digite o valor para incluí-lo no QR Code e no Pix Copia e Cola. Com o campo vazio, o valor é escolhido no banco. Confira o destinatário e o valor antes de confirmar qualquer transferência.
3. Informe o valor efetivamente enviado, os dados solicitados e sua chave Pix. Anexe o comprovante em imagem ou PDF e escolha um palpite de seis dezenas.
4. Envie a participação e guarde o protocolo. A avaliação de 1 a 5 é obrigatória após o envio. A sugestão é opcional e aceita até 500 caracteres.
5. Consulte a situação pelo mesmo navegador. A aplicação usa códigos locais para reconhecer inscrições e avaliações pendentes. Limpar os dados do navegador pode impedir esse reconhecimento.

## Tecnologias utilizadas

| Camada | Tecnologia e finalidade |
| --- | --- |
| Interface | HTML, CSS responsivo, JavaScript, Canvas e APIs nativas do navegador |
| Servidor | Node.js 24+, módulos ES, HTTP nativo e API baseada em Request e Response |
| Persistência | SQLite via node:sqlite, com migrações SQL em drizzle/ |
| Pix | BR Code estático, CRC e geração local do QR Code com qrcode-generator |
| Localidades | Lista de municípios do IBGE incorporada à aplicação e códigos de país de libphonenumber-js |
| Implantação | Docker, Docker Compose e proxy HTTPS ou Cloudflare Tunnel |
| Testes | node:test e node:assert |

O caminho documentado para a instalação completa é **Node.js com SQLite**. O exemplo de configuração do Cloudflare Workers é uma alternativa de desenvolvimento. Recursos do adaptador local, como logs em SQLite e exclusão integral de grupos, não têm garantia de equivalência nesse ambiente.

## Dados e backups

| Arquivo ou diretório | Conteúdo |
| --- | --- |
| bolao.sqlite | Contas, grupos, inscrições, comprovantes, avaliações e histórico |
| logs.sqlite | Eventos técnicos e dados de suporte das tentativas de envio |
| copias/ | Cópias do banco principal, incluindo anexos |

No computador, os arquivos ficam em **dados-locais/**. No Docker, ficam em **/dados** dentro do volume persistente. O serviço de cópia diária mantém as sete cópias mais recentes do banco principal. Ele não inclui o banco de logs. No modo local, programe as cópias separadamente.

~~~bash
# Cópia manual no computador
node local/copia.mjs

# Cópia manual e inspeção no Docker
docker compose exec bolao node local/copia.mjs
docker compose exec bolao ls -lh /dados/copias
docker compose logs --tail=20 copia
~~~

Guarde também uma cópia protegida fora da VPS. Antes de restaurar, preserve o estado atual, pare os serviços que escrevem no banco e siga o [procedimento de restauração](docs/INSTALAR-NA-VPS.md#levar-um-banco-existente-ou-restaurar-uma-cópia). Teste primeiro em uma instância isolada. **Não remova o volume de dados ao atualizar.**

### Privacidade e suporte

- Pessoas com o link podem ver informações de participação. Compartilhe o convite com cuidado.
- Em **Organizador → Ajustes → Logs técnicos**, o proprietário pode filtrar por código, nome, bolão, empresa, filial, setor, nível e operação. Marque **Uma linha por tentativa identificada** para resumir os envios.
- Os registros podem conter nome, dados organizacionais, valor, dezenas, final mascarado da chave, situação do anexo, navegador e sistema operacional. O arquivo do comprovante não é copiado para os logs. A limpeza é periódica, com retenção de 30 dias e limite de 400 mil eventos.
- Proteja o acesso ao servidor, aos volumes e aos backups. Nunca envie ao Git arquivos .env, bancos, comprovantes, logs, tokens ou dados reais de participantes.
- A instalação pública é de responsabilidade de quem a opera. Revise os requisitos de privacidade e as regras aplicáveis ao seu uso.

## Desenvolvimento

| Caminho | Responsabilidade |
| --- | --- |
| src/pagina/ | Telas, estilos e comportamento do navegador |
| src/comum/ | Cálculos e validações compartilhadas |
| src/servidor/ | Rotas, autenticação, inscrições, relatórios e regras do sistema |
| local/ | Servidor Node, adaptador SQLite, logs, demonstração e backups |
| drizzle/ | Migrações ordenadas do banco principal |
| scripts/ | Montagem e validação dos artefatos |
| worker/ e dist/ | Arquivos gerados pelo build |
| testes/ | Testes de cálculo, API e persistência |

Edite os fontes e gere os artefatos antes de iniciar ou testar a nova versão. O Dockerfile copia o worker já compilado.

~~~bash
npm run build
npm test
npm start
~~~

Para uma atualização por Git, faça backup primeiro. Com a árvore de trabalho limpa e os artefatos atualizados no repositório, execute:

~~~bash
git pull --ff-only
docker compose up -d --build bolao copia
docker compose ps
~~~

A aplicação aplica as migrações pendentes na inicialização. Em instalações com túnel, mantenha o perfil correspondente ativo.

### Solução de problemas

| Sintoma | O que verificar |
| --- | --- |
| Falha ao importar node:sqlite | Verifique a versão de Node.js usada no terminal. |
| Porta ocupada | Ajuste BOLAO_PORT no modo local ou PORTA no .env do Docker e a porta do proxy. |
| Convite só abre no próprio computador | Configure o domínio público com HTTPS. |
| Origem inválida ou erro 403 | Confira DOMINIO, o endereço acessado e o cabeçalho Host encaminhado pelo proxy. |
| QR Code indisponível | Verifique tipo e formato da chave, titular, cidade e cota mínima. |
| Falha ao enviar | Confira o protocolo e o código de suporte. Tente novamente na mesma tela, sem repetir o Pix. |
| Alteração de código não aparece | Execute o build, recrie o contêiner e atualize a página. |

Para relatar um problema, use [Issues](https://github.com/eualanteixeira/bolao/issues) com passos reproduzíveis e dados fictícios. Remova informações pessoais de imagens e mensagens antes de publicar.
