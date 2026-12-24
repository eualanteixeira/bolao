# Instalar o Bolão Fácil na VPS com Docker

Este guia pode ser seguido por uma pessoa ou por um assistente com acesso à VPS.

## Resumo para quem vai executar

- **O que é:** um servidor Node.js 24 em um contêiner, sem dependências externas. Banco SQLite. Os anexos (fotos e PDFs de até 5 MB) ficam dentro do banco, como BLOB.
- **Onde ficam os dados:** no volume `bolao-facil-dados`. **Nunca apague esse volume** e nunca rode `docker compose down -v`, `docker volume rm` ou `docker volume prune -a`.
- **Rede:** o sistema atende só em `127.0.0.1` da VPS. O acesso público passa pela Cloudflare, sempre com HTTPS.
- **Não mude** o que já roda na VPS: outros contêineres, sites, túneis, firewall ou DNS. Se algo daqui entrar em conflito com o que existe, pare e pergunte ao dono.
- **Antes de criar ou alterar** registros de DNS, túneis ou configuração de proxy, mostre a mudança ao dono e espere o "sim".

Informações que o dono precisa dar:

1. O endereço do sistema, por exemplo `bolao.seudominio.com.br`. O domínio já deve estar na Cloudflare.
2. O arquivo `Bolao-Facil-v14.3.zip`.

## 1. Conferir a VPS

```bash
docker --version
docker compose version
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
sudo ss -ltnp | grep -E ':(80|443|8787) ' || echo "portas 80, 443 e 8787 livres"
systemctl is-active cloudflared nginx caddy apache2 2>/dev/null
df -h /
```

- Sem Docker, ou sem `docker compose` (com espaço): instale pelo guia oficial em https://docs.docker.com/engine/install/ e volte aqui.
- Se a porta 8787 estiver em uso, escolha outra, como 8790, e use em `PORTA` no passo 3.
- Anote se já existe `cloudflared`, Nginx, Caddy ou Traefik. Isso decide o passo 5.

## 2. Enviar e descompactar

No computador onde está o zip, trocando usuário e endereço:

```bash
scp Bolao-Facil-v14.3.zip usuario@IP_DA_VPS:~/
```

Na VPS:

```bash
sudo mkdir -p /opt/bolao-facil
sudo chown "$USER" /opt/bolao-facil
cd /opt/bolao-facil
unzip ~/Bolao-Facil-v14.3.zip
cd bolao-facil-v14.3
```

Se faltar o `unzip`: `sudo apt install -y unzip`.

## 3. Configurar

```bash
cp env.exemplo .env
chmod 600 .env
nano .env
```

Preencha `DOMINIO` só com o endereço, sem `https://` e sem barra no fim:

```
DOMINIO=bolao.seudominio.com.br
PORTA=8787
TUNNEL_TOKEN=
```

O sistema só responde a esse endereço exato. Abrir pelo IP dá erro 403, e isso é o esperado.

## 4. Subir

```bash
docker compose up -d --build
docker compose ps
```

O serviço `bolao` deve aparecer como `healthy` em até um minuto. Depois confira, trocando o endereço (e a porta, se mudou):

```bash
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: bolao.seudominio.com.br' http://127.0.0.1:8787/
```

O resultado certo é `200`. Se der outro, veja `docker compose logs bolao`.

## 5. Ligar à Cloudflare

Escolha **um** caso, conforme o que foi encontrado no passo 1.

Antes, veja em **DNS** no painel da Cloudflare se o endereço escolhido já existe. Se existir, pergunte ao dono antes de mexer.

### Caso A: já existe um túnel (`cloudflared`) instalado direto na VPS

No painel da Cloudflare: **Networking → Tunnels →** o túnel existente **→ Routes → Add route → Published application**.

- Subdomain e Domain: o endereço escolhido
- Service URL: `http://localhost:8787`

O registro de DNS é criado sozinho. Se o túnel for configurado por arquivo (`config.yml`), acrescente a regra antes da última e reinicie o `cloudflared`:

```yaml
  - hostname: bolao.seudominio.com.br
    service: http://localhost:8787
```

Nesse caso o DNS é criado com `cloudflared tunnel route dns NOME_DO_TUNEL bolao.seudominio.com.br`.

### Caso B: o túnel ou o proxy já roda em outro contêiner

Dentro de um contêiner, `localhost` é ele mesmo. Ligue os dois na mesma rede:

```bash
docker network connect bolao-facil_default NOME_DO_CONTEINER
```

Depois crie a rota como no caso A, com a Service URL `http://bolao:8787`. Se esse contêiner for recriado, a ligação se perde: para deixar permanente, declare a rede externa `bolao-facil_default` no compose dele.

### Caso C: ainda não existe túnel

1. No painel: **Networking → Tunnels → Create a tunnel**. Dê um nome, como `bolao`, e crie.
2. Na tela de instalação, copie **só o token**, o texto longo do comando mostrado. Não rode o comando.
3. Coloque o token em `TUNNEL_TOKEN` no `.env`. O token dá controle do túnel: não o envie a ninguém.
4. Suba junto com o projeto:

```bash
docker compose --profile tunel up -d
docker compose logs tunel | tail -20
```

5. Com o túnel conectado, crie a rota como no caso A, com a Service URL `http://bolao:8787`.

### Caso D: Nginx na VPS, com o domínio apontando para o IP

```nginx
server {
    listen 443 ssl;
    server_name bolao.seudominio.com.br;
    ssl_certificate     /caminho/do/certificado.pem;
    ssl_certificate_key /caminho/da/chave.pem;
    client_max_body_size 7m;
    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
    }
}
```

- `client_max_body_size 7m` é necessário. Sem isso o Nginx recusa comprovantes acima de 1 MB.
- No DNS da Cloudflare, deixe o registro com a nuvem laranja (Proxied). Em **SSL/TLS**, use **Full (strict)**. Essa opção vale para o domínio inteiro: confira os outros sites antes de mudar.
- O sistema usa o cabeçalho `CF-Connecting-IP` para limitar tentativas de senha. Para ninguém forjá-lo, as portas 80 e 443 devem aceitar só os endereços da Cloudflare (https://www.cloudflare.com/ips/). Com túnel isso não é preciso.

## 6. Criar o administrador

Faça isto **logo depois** de o endereço funcionar. Quem usar o código primeiro vira o dono do sistema.

```bash
docker compose logs bolao | grep -A1 'código temporário' | tail -2
```

1. O dono abre `https://bolao.seudominio.com.br` e clica em **Configurar primeiro acesso**.
2. Usa o código e cria o próprio e-mail e uma senha de 12 caracteres ou mais.

A senha é digitada só no site, pelo dono. Não deve ser passada ao assistente. O código muda a cada reinício e deixa de valer assim que o administrador é criado.

## 7. Conferir

- [ ] `https://endereço` abre com cadeado, também no celular fora do Wi-Fi.
- [ ] O dono consegue entrar como administrador.
- [ ] Em **Bolões**, a chave Pix, o titular, o prazo e a cota estão preenchidos.
- [ ] Uma inscrição de teste com foto funciona, e a foto abre em **Participações**. Depois, recuse a inscrição de teste.
- [ ] `docker compose restart bolao` e os dados continuam lá.
- [ ] No dia seguinte, `docker compose exec bolao ls -lh /dados/copias` mostra a cópia.

## Cópias de segurança

O serviço `copia` guarda uma cópia por dia e mantém as 7 mais recentes. Elas ficam na mesma VPS: se a VPS se perder, elas vão junto. Baixe uma de tempos em tempos.

Fazer uma cópia agora e trazê-la para fora do contêiner:

```bash
docker compose exec bolao node local/copia.mjs
docker compose cp bolao:/dados/copias ./copias
chmod -R go= ./copias
```

O arquivo tem nomes, chaves Pix e comprovantes **sem criptografia**. Guarde em local privado, não envie a ninguém e apague a pasta `./copias` da VPS depois de baixar.

## Levar um banco existente, ou restaurar uma cópia

Isto **substitui** os dados atuais. Faça uma cópia antes. Coloque o arquivo na pasta do projeto com o nome `bolao.sqlite` e rode:

```bash
docker compose stop bolao copia
docker run --rm -u 0 -v bolao-facil-dados:/dados -v "$PWD":/origem:ro bolao-facil:14.3 \
  sh -c 'cp /origem/bolao.sqlite /dados/bolao.sqlite && rm -f /dados/bolao.sqlite-* && chown node:node /dados/bolao.sqlite && chmod 600 /dados/bolao.sqlite'
docker compose up -d
```

O banco da cópia usada no computador está em `dados-locais/bolao.sqlite`. Feche o programa antes de copiá-lo.

## Atualizar para uma versão nova

1. Faça uma cópia e traga para fora do contêiner, como acima.
2. Descompacte a versão nova em `/opt/bolao-facil`, ao lado da atual.
3. Copie o `.env` da pasta antiga para a nova.
4. Na pasta nova: `docker compose up -d --build` (com `--profile tunel` no caso C, antes do `up`).

O nome do projeto e o volume são fixos, então os dados continuam. Voltar para uma versão antiga exige restaurar a cópia feita antes.

## Se algo der errado

| O que aparece | Causa provável |
|---|---|
| Erro 403 com a página em branco | O endereço aberto é diferente do `DOMINIO`, ou o proxy não repassa o `Host`. No túnel, preencha **HTTP Host Header** na rota com o endereço |
| "Origem inválida" ao enviar | O site foi aberto sem `https://`. Ative **Always Use HTTPS** na Cloudflare |
| Erro 502 | O contêiner não está `healthy`, ou a Service URL está errada: `localhost` no caso A, `bolao` nos casos B e C |
| Erro 1033 | O túnel está desligado: `docker compose logs tunel` |
| Erro 413 ao anexar | Falta `client_max_body_size 7m` no Nginx |
| Mudança no `.env` não teve efeito | Rode `docker compose up -d` de novo. `restart` não relê o arquivo |

## Texto pronto para passar ao assistente

> Você tem acesso à minha VPS. Quero instalar nela o sistema Bolão Fácil, com Docker. O arquivo é o `Bolao-Facil-v14.3.zip`, e o guia está dentro dele em `docs/INSTALAR-NA-VPS.md`. Leia o guia inteiro antes de começar e siga na ordem. O endereço será **[PREENCHA: bolao.seudominio.com.br]**, e meu domínio já está na Cloudflare.
>
> Comece só pelo passo 1, que não altera nada, e me diga o que encontrou e qual caso do passo 5 se aplica. Não mexa em outros sites, contêineres, túneis ou regras de firewall. Peça minha confirmação antes de alterar DNS, túnel ou proxy. Nunca apague volumes do Docker. Quando chegar ao passo 6, me passe o código, e eu mesmo crio o administrador no site.
