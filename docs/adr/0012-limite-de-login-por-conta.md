# 0012. Limite de login por conta, além do limite por IP

- Status: Aceita (complementa o 0004 e o 0006)
- Data: 2026-12-11

## Contexto

Com a web na Vercel (ADR 0011), há dois caminhos até a API: direto no Render e
pelo repasse, que soma um proxy. Com `TRUST_PROXY=3`, o limite por IP funciona no
caminho direto, mas pela web a API vê o endereço da Vercel, que muda entre as
chamadas, e o limite não segura. Aumentar o número aceitaria `X-Forwarded-For`
forjado no caminho direto.

Opções: limitar por conta; ou fazer a Vercel enviar um segredo e a API, ao
reconhecê-lo, confiar no IP informado por ela.

## Decisão

Limitar também por conta: 10 tentativas a cada 15 minutos por e-mail, exista ou
não a conta. Um login certo zera o contador. O limite por IP continua.

## Consequências

- A proteção da senha não depende mais do caminho nem do número de proxies.
- Quem souber o e-mail pode impedir novos logins por até 15 minutos. Sessões
  abertas continuam, porque a renovação não passa por esse limite.
- O contador fica em memória: zera quando o serviço reinicia e não serviria para
  mais de uma instância (rever na ida para a AWS). Há um teto de 10 mil e-mails:
  acima dele saem só contas já liberadas, nunca um bloqueio ativo, e se não sobrar
  vaga o e-mail novo deixa de ser contado.
- Inundar a API com e-mails inventados pela web não é barrado pelo IP (ver acima)
  e cada tentativa gasta CPU no hash da senha; um teto global de tentativas por
  minuto ou o segredo entre a Vercel e a API resolveriam.
- O segredo entre a Vercel e a API e um segundo fator ficam como melhorias.
