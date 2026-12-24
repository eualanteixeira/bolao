# Teste de usabilidade e responsividade

Feito em 22/12/2026 na versão 14.1, com sete agentes de IA simulando pessoas. Cada um usou a própria cópia do sistema, dados fictícios e tarefas reais, sem instruções de onde tocar. Isso encontra muita coisa, mas **não substitui** ver pessoas de verdade usando, nem um celular físico, Safari, Firefox ou leitor de tela real.

| Perfil | Aparelho | Conseguiu |
|---|---|---|
| Dona Marlene, 58, pouca prática | Android 360×740 | Participar, com dificuldade. Não descobriu quanto receberia nem como trocar uma dezena |
| Diego, 27, apressado | iPhone 390×844 | Tudo. Participou em 10 toques |
| Paula, 35, primeiro acesso | Notebook 1366×768 | As 11 tarefas, duas com dificuldade |
| Seu Jorge, 49, organiza pelo celular | 390×844 | Tudo, menos registrar que um Pix não entrou |
| Teclado, leitor de tela, zoom e contraste | 1280×800 a 320×256 | Participar só com o teclado. Nenhuma violação real no axe-core |
| Renato, colaborador, e um participante curioso | 1440×900 | Nenhuma tentativa de ver dado alheio funcionou |
| Responsividade | 16 tamanhos, de 280 a 2.560 px | Nenhuma página passou da largura da tela |

## Corrigido na 14.2

Dinheiro e acesso, reproduzidos antes e cobertos por teste automático depois:

1. **Reabrir um bolão premiado deixava entrar gente nova**, que tirava parte do valor dos outros. Com prêmio registrado, ninguém mais entra.
2. **Um comprovante repetido passava com uma letra trocada no ID do Pix.** Arquivo igual ao de alguém já confirmado, ou ID quase igual a outro, agora pede uma segunda confirmação e diz de quem é.
3. **Uma janela de edição aberta há mais tempo devolvia a chave Pix antiga sem avisar.** Agora o sistema recusa e pede para abrir de novo.
4. **Dava para trocar a própria senha sem informar a atual**, em Editar acesso.
5. **O valor do extrato vinha preenchido** com o que a pessoa informou. Agora começa vazio e mostra o informado ao lado.

Uso:

6. O erro aparece junto do campo, não mais fora da tela, e some ao corrigir.
7. Recarregar a página não apaga o que foi digitado, nem duplica a inscrição. O arquivo precisa ser anexado de novo.
8. Um segundo toque em Enviar não abre mais um formulário vazio.
9. A Visão geral não fica mais presa ao bolão escolhido na Calculadora ou no Fechamento, o que escondia pendentes.
10. As janelas de compra e de troca de link dizem de qual bolão são.
11. O histórico mostra data e valor no formato brasileiro. O cartão mostra quem confirmou e quando.
12. O WhatsApp de um bolão encerrado não convida mais a participar.

Tela e acessibilidade:

13. Valores em reais e percentuais não quebram mais no meio do número.
14. Dezenas com tamanho adequado em telas de 600 px; conferência legível em celular estreito; jogos comprados separados por linha.
15. Bordas de campo mais escuras, "Enviando…" legível, contraste forçado do Windows, foco na confirmação e no seletor de bolão.

## Corrigido na 14.3

- Quem já se inscreveu e volta ao link pelo mesmo aparelho vê "Sua participação", com situação e motivo de recusa.
- O bolão tem valor da cota, mostrado com a chave Pix e já preenchido na inscrição.
- O organizador pode recusar uma inscrição, com motivo, e desfazer.

## Não corrigido

Em ordem de importância. O sistema funciona sem isso, mas o primeiro item de cada lista faz falta no dia a dia.

**Para o participante**
- Não dá para trocar uma dezena depois de enviar.
- O mesmo comprovante pode ser enviado de novo sem aviso para a pessoa. O organizador vê o alerta.
- A chave Pix do organizador é aceita no campo "Sua chave Pix".
- O Rateio não explica que pendentes ainda não entraram na conta.
- O aviso do que fica visível para o grupo vem depois do passo do Pix.
- Um bolão sem chave Pix cadastrada ainda aceita inscrição.
- O botão voltar do celular sai do bolão em vez de voltar uma aba.

**Para o organizador**
- Não há controle de quem já recebeu a parte do prêmio.
- O comprovante da compra pode ser removido com o bolão fechado, e o grupo só lê que ele não foi anexado.
- Se a sessão vencer com uma janela preenchida, o que foi digitado nela se perde. A tecla Esc também descarta sem perguntar.
- Quem é o único proprietário e esquece a senha não tem como recuperar pela tela. Mantenha dois proprietários.
- Bolão criado por engano não pode ser excluído.
- A janela de conferência é estreita em notebook, e o ID do comprovante só se lê ampliando.
- A Calculadora mostra o custo, mas não ajuda a escolher entre as opções.

**Textos e acessibilidade**
- "Rateio", "Protocolo", "Administração" e "Proprietário" confundem quem não é da área.
- O título da página não muda de uma aba para outra, e o teclado passa por 60 paradas nas dezenas.
- Em 280 px, nomes e prêmios muito longos ainda quebram no cartão do bolão.
