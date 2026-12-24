// Consulta somente o código enviado. Nunca repete o POST de inscrição automaticamente.
async function confirmarEnvio(dados, progresso, chamar = api, referencia = '') {
  const headers = referencia ? {'x-tentativa':referencia} : {}
  try {
    const r = await chamar('/api/join', {method:'POST',headers,body:dados})
    if (r?.ok && r.protocol) return r
  } catch (e) {
    if (referencia && e.rede) eventoTecnico('sem_resposta',referencia)
    if (!e.rede && !(e.status >= 500)) throw e
  }
  if (referencia) eventoTecnico('consulta_envio',referencia)
  progresso('Conferindo se a inscrição chegou…')
  const group = dados.get('group'), submission = dados.get('submission')
  const ctl = new AbortController()
  const limite = setTimeout(()=>ctl.abort(),8000)
  let consultou = false
  try {
    const r = await chamar('/api/mine',{method:'POST',signal:ctl.signal,headers:{...headers,'content-type':'application/json'},body:JSON.stringify({group,submissions:[submission]})})
    const salvo = r.mine.find(x=>x.submission===submission && x.protocol)
    if (salvo) return {ok:true,protocol:salvo.protocol,recuperado:true,feedbackPending:salvo.feedbackPending}
    consultou = true
  } catch {} finally { clearTimeout(limite) }
  throw new Error((consultou ? 'Ainda não encontramos este envio.' : 'Não foi possível confirmar o envio.')+' Não faça outro Pix. Confira sua conexão e toque em Enviar participação nesta mesma tela. O código do envio será mantido.')
}
