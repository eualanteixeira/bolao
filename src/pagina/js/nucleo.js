// Base da página: HTML seguro por padrão, chamadas à API, diálogos e relógio.
const $ = (id) => document.getElementById(id)
class Marcacao { constructor(s) { this.s = s } }
const trecho = (v) =>
  v instanceof Marcacao ? v.s
  : Array.isArray(v) ? v.map(trecho).join('')
  : v === false || v === null || v === undefined ? ''
  : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// Todo valor interpolado é escapado, exceto o que veio de outro html``.
const html = (p, ...v) => new Marcacao(p.reduce((a, s, i) => a + s + (i < v.length ? trecho(v[i]) : ''), ''))
// Só toca na tela se algo mudou: preserva foco, seleção e rolagem nas atualizações automáticas.
function pintar(el, m) {
  if (!el || el.pintado === m.s) return false
  el.innerHTML = m.s
  el.pintado = m.s
  return true
}

const reais = (c) => ((Number(c) || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const paraCampo = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dois = (n) => String(n).padStart(2, '0')
const quando = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const fuso = (ms = Date.now()) => new Intl.DateTimeFormat('pt-BR', { timeZoneName: 'short' }).formatToParts(ms).find((x) => x.type === 'timeZoneName').value
const porcento = (v, total) => ((100 * v) / total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'
const plural = (n, um, varios) => n.toLocaleString('pt-BR') + ' ' + (n === 1 ? um : varios)
const local = (g) => [g.branch, g.sector].filter(Boolean).join(', ')
const bolinhas = (n) => html`<div class="dezenas">${n.map((x) => html`<span>${dois(x)}</span>`)}</div>`
const iniciais = (nome) => (nome || '?').split(' ').filter(Boolean).filter((_, i, a) => i === 0 || i === a.length - 1).map((x) => x[0]).join('').toUpperCase()
const pessoa = (nome, lugar) => html`<div class="pessoa"><span class="iniciais" aria-hidden="true">${iniciais(nome)}</span><span>${nome || 'Nome privado'}${lugar && html`<small>${lugar}</small>`}</span></div>`
const selo = (pago) => (pago ? html`<span class="selo">Confirmado</span>` : html`<span class="selo espera">Pendente</span>`)

const estado = { eu: null, configurar: false, convite: new URLSearchParams(location.search).get('bolao'), anterior: null, diferenca: 0 }
const agora = () => Date.now() + estado.diferenca
// O nome do sistema é escolhido pelo organizador e chega com cada consulta.
const nomeSistema = () => $('marcaNome').textContent
const intitular = (parte) => { document.title = (parte ? parte + ' | ' : '') + nomeSistema() }

async function api(caminho, opcoes = {}) {
  let r
  try {
    r = await fetch(caminho, { credentials: 'same-origin', ...opcoes })
  } catch {
    throw Object.assign(new Error('Sem conexão. Verifique a internet e tente de novo.'), { rede: true })
  }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || 'Falha no servidor. Tente de novo.'), { status: r.status, dados: d })
  if (d.now) estado.diferenca = d.now - Date.now()
  if (d.brand && d.brand !== nomeSistema()) {
    document.title = document.title.replace(nomeSistema(), () => d.brand)
    $('marcaNome').textContent = d.brand
  }
  return d
}
const enviar = (caminho, corpo) => api(caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })

// Mostra o erro junto do campo, que é para onde a tela vai. Sem campo, fica perto do botão de enviar.
function mostrarErro(erro, texto, el, depoisDe) {
  const f = erro.closest('form')
  const caixa = el?.closest('.campo')
  for (const x of f.querySelectorAll('[aria-errormessage]')) corrigido(x)
  if (depoisDe) depoisDe.after(erro)
  else if (caixa) caixa.append(erro)
  else f.querySelector('[type=submit]').closest('.acoes').before(erro)
  erro.textContent = texto
  if (el?.matches('input,select,textarea')) {
    el.setAttribute('aria-invalid', 'true')
    el.setAttribute('aria-errormessage', erro.id)
  }
  el?.focus()
  erro.scrollIntoView({ block: 'nearest' })
}
function corrigido(el) {
  $(el.getAttribute('aria-errormessage'))?.replaceChildren()
  el.removeAttribute('aria-errormessage')
  el.removeAttribute('aria-invalid')
}
// Corrigiu, o aviso some.
document.addEventListener('input', (e) => { if (e.target.hasAttribute?.('aria-errormessage')) corrigido(e.target) })

let tempoAviso
function avisar(texto) {
  $('aviso').textContent = texto
  $('aviso').classList.add('ver')
  clearTimeout(tempoAviso)
  tempoAviso = setTimeout(() => $('aviso').classList.remove('ver'), 4000)
}

const campo = (rotulo, nome, { tipo = 'text', valor = '', extra = '', ajuda = '' } = {}) =>
  html`<div class="campo"><label for="c-${nome}">${rotulo}</label><input id="c-${nome}" name="${nome}" type="${tipo}" value="${valor}" ${new Marcacao(extra)}>${ajuda && html`<small>${ajuda}</small>`}</div>`
const DINHEIRO = 'required inputmode="decimal" autocomplete="off" placeholder="0,00"'

// Diálogo com formulário. aoEnviar recebe os dados; se falhar, o erro aparece dentro dele.
let encerrarDialogo = null
function dialogo({ titulo, corpo, botao = 'Salvar', perigo = false, aoEnviar, aoAbrir }) {
  const d = $('dialogo')
  // Um diálogo novo encerra o anterior. O evento "close" chega atrasado, por isso onclose confere d.open.
  if (d.open) d.close()
  encerrarDialogo?.()
  return new Promise((resolver) => {
    d.innerHTML = html`<form novalidate><div class="d-topo"><h2 id="dialogoTitulo">${titulo}</h2><button type="button" class="fechar" aria-label="Fechar" data-fechar>×</button></div>${corpo}<p class="erro" role="alert" id="erroDialogo"></p>${
      aoEnviar && html`<div class="acoes"><button class="botao ${perigo ? 'perigo' : 'forte'}" type="submit">${botao}</button><button type="button" class="botao" data-fechar>Cancelar</button></div>`
    }</form>`.s
    let ok = false
    const f = d.querySelector('form')
    f.onsubmit = async (e) => {
      e.preventDefault()
      const erro = f.querySelector('.erro')
      erro.textContent = ''
      const ruim = [...f.elements].find((x) => x.willValidate && !x.checkValidity())
      if (ruim) {
        const nome = ruim.labels?.[0]?.textContent.trim()
        return mostrarErro(erro, ruim.type === 'checkbox' ? 'Marque a confirmação para continuar.' : (nome ? nome + ': ' : '') + ruim.validationMessage, ruim, ruim.closest('.marcar'))
      }
      const b = f.querySelector('[type=submit]')
      b.disabled = true
      try {
        await aoEnviar(await dadosDe(f), f)
        if (!f.isConnected) return
        ok = true
        d.close()
      } catch (x) {
        if (sessaoExpirou(x)) return
        mostrarErro(erro, x.message)
      } finally {
        b.disabled = false
      }
    }
    d.onclick = (e) => { if (e.target.closest('[data-fechar]')) d.close() }
    encerrarDialogo = () => { encerrarDialogo = null; d.innerHTML = ''; resolver(ok) }
    d.onclose = () => { if (!d.open) encerrarDialogo?.() }
    d.showModal()
    ;(f.querySelector('[autofocus]') || f.querySelector('input,select,textarea') || f.querySelector('.fechar')).focus()
    aoAbrir?.(f)
  })
}
const perguntar = (titulo, texto, botao, perigo = true) => dialogo({ titulo, corpo: html`<p class="bloco">${texto}</p>`, botao, perigo, aoEnviar: async () => {} })
const pedirMotivo = (titulo, texto, botao, acao) =>
  dialogo({ titulo, botao, perigo: true, corpo: html`<p class="bloco">${texto}</p>${campo('Motivo', 'reason', { extra: 'required minlength="5" maxlength="300"' })}`, aoEnviar: (f) => acao(f.get('reason')) })

// Texto pronto para mandar no grupo.
const whatsapp = (g, link) => 'https://wa.me/?text=' + encodeURIComponent(g.name + (g.closed_at || agora() >= g.deadline ? ': acompanhe pelo link ' + link : ': participe e acompanhe pelo link ' + link + '\nInscrições até ' + quando(g.deadline) + '.' + (g.quota ? '\nCota: ' + reais(g.quota) + '.' : '')))
async function copiar(texto, feito = 'Copiado.') {
  try {
    await navigator.clipboard.writeText(texto)
    avisar(feito)
  } catch {
    // Alguns navegadores exigem um novo toque depois da consulta ao servidor.
    dialogo({
      titulo: 'Copie o texto abaixo',
      corpo: html`<div class="campo"><textarea id="paraCopiar" readonly aria-label="Texto para copiar">${texto}</textarea></div>`,
      botao: 'Copiar',
      aoAbrir: () => $('paraCopiar').select(),
      aoEnviar: async () => {
        $('paraCopiar').select()
        try { await navigator.clipboard.writeText(texto) } catch { if (!document.execCommand('copy')) throw new Error('Mantenha o texto pressionado para copiar.') }
        avisar(feito)
      },
    })
  }
}

function contagem(prazo) {
  const s = Math.max(0, Math.ceil((prazo - agora()) / 1000))
  if (!s) return 'Encerrado'
  const d = Math.floor(s / 86400)
  return (d ? plural(d, 'dia', 'dias') + ' ' : '') + dois(Math.floor((s % 86400) / 3600)) + ':' + dois(Math.floor((s % 3600) / 60)) + ':' + dois(s % 60)
}
const aCada = [] // funções chamadas a cada segundo
setInterval(() => {
  for (const el of document.querySelectorAll('[data-prazo]')) el.textContent = contagem(Number(el.dataset.prazo))
  for (const f of aCada) f()
}, 1000)

const acoes = {}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-acao]')
  if (!b || b.disabled) return
  try {
    await acoes[b.dataset.acao]?.(b.dataset.id, b)
  } catch (x) {
    if (!sessaoExpirou(x)) avisar(x.message)
  }
})
const atraso = (f, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms) } }

// O contexto de suporte acompanha apenas tentativas de envio.
const novaReferencia = () => crypto.randomUUID().replaceAll('-','').slice(0,16).toUpperCase()
const filaTecnica = []
let errosTecnicos = 0
function eventoTecnico(etapa,codigo = novaReferencia(),repetir = true,tentativa = undefined) {
  const guardar = () => { if (repetir && filaTecnica.length < 12) filaTecnica.push([etapa,codigo,tentativa]) }
  try {
    fetch('/api/evento',{method:'POST',credentials:'omit',keepalive:true,headers:{'content-type':'application/json','x-tentativa':codigo},body:JSON.stringify({etapa,tentativa})}).catch(guardar)
  } catch { guardar() }
}
window.addEventListener('online',()=>{for (const [etapa,codigo,tentativa] of filaTecnica.splice(0)) eventoTecnico(etapa,codigo,false,tentativa)})
window.addEventListener('error',()=>{if (++errosTecnicos<=5) eventoTecnico('erro_js')})
window.addEventListener('unhandledrejection',()=>{if (++errosTecnicos<=5) eventoTecnico('promessa_rejeitada')})
