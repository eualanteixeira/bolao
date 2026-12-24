// Anexos: escolha do arquivo, prévia da imagem, redução de fotos grandes e visualização ampliada.
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
const LIMITE_ARQUIVO = 5 * 1024 * 1024
const anexos = new WeakMap() // campo de arquivo → promessa com { arquivo, url }
const tamanho = (b) => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB')

// "reduzir": acima desse tamanho a foto é diminuída no próprio aparelho antes de ir para o servidor.
const campoAnexo = (rotulo, nome, { ajuda = '', obrigatorio = false, reduzir = LIMITE_ARQUIVO } = {}) => html`<div class="campo anexo" data-anexo="${rotulo}" data-reduzir="${reduzir}"><span class="rotulo">${rotulo}</span>
  <input id="c-${nome}" name="${nome}" type="file" accept="${TIPOS.join()}" ${obrigatorio && 'required'} aria-label="${rotulo}" aria-describedby="a-${nome}">
  <label class="anexar" for="c-${nome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7 9m5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg><b>Anexar foto ou PDF</b></label>
  <div class="anexado" role="status" hidden></div><small id="a-${nome}">${ajuda}</small></div>`

async function abrirImagem(arquivo) {
  const url = URL.createObjectURL(arquivo)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
    return img
  } catch {
    throw new Error('Este arquivo não abriu. Use uma foto JPEG, PNG ou WebP, ou um PDF.')
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}
async function prepararArquivo(arquivo, reduzir) {
  if (arquivo.type === 'application/pdf') {
    if (arquivo.size > LIMITE_ARQUIVO) throw new Error('O PDF passa de 5 MB. Envie uma foto ou captura de tela.')
    return arquivo
  }
  const img = await abrirImagem(arquivo)
  if (TIPOS.includes(arquivo.type) && arquivo.size <= Math.min(reduzir, LIMITE_ARQUIVO)) return arquivo
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(img.naturalWidth * k))
  tela.height = Math.max(1, Math.round(img.naturalHeight * k))
  const x = tela.getContext('2d')
  x.fillStyle = '#fff'
  x.fillRect(0, 0, tela.width, tela.height)
  x.drawImage(img, 0, 0, tela.width, tela.height)
  const menor = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.85))
  if (!menor || menor.size > LIMITE_ARQUIVO) throw new Error('A imagem é grande demais. Tente uma captura de tela.')
  return new File([menor], arquivo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
}

async function anexar(campo) {
  const caixa = campo.closest('[data-anexo]')
  const area = caixa.querySelector('.anexado')
  const original = campo.files[0]
  anexos.get(campo)?.then((a) => URL.revokeObjectURL(a.url)).catch(() => {})
  anexos.delete(campo)
  caixa.classList.toggle('cheio', !!original)
  area.hidden = !original
  area.replaceChildren()
  delete campo.dataset.falhou
  if (!original) return
  const ref = campo.dataset.ref = novaReferencia()
  eventoTecnico('anexo_inicio',ref)
  area.innerHTML = html`<p class="apoio">Preparando a prévia…</p>`.s
  // Copia o anexo enquanto o navegador tem acesso ao arquivo do celular.
  const espera = prepararArquivo(original, Number(caixa.dataset.reduzir)).then(async arquivo => {
    if (arquivo !== original) return arquivo
    try { return new File([await arquivo.arrayBuffer()], arquivo.name, {type:arquivo.type}) }
    catch { throw new Error('Não foi possível ler o comprovante. Anexe o arquivo novamente.') }
  }).then((arquivo) => ({ arquivo, url: URL.createObjectURL(arquivo) }))
  anexos.set(campo, espera)
  try {
    const { arquivo, url } = await espera
    if (anexos.get(campo) !== espera) return
    eventoTecnico('anexo_pronto',ref)
    area.innerHTML = html`${arquivo.type === 'application/pdf'
      ? html`<a class="folha-pdf" href="${url}" target="_blank" rel="noopener">PDF<span>Abrir</span></a>`
      : html`<button type="button" class="ver" data-acao="ampliar" aria-label="Ampliar a imagem anexada"><img src="${url}" alt="Prévia do arquivo anexado"></button>`}
    <div><p class="certo">Arquivo anexado</p><p class="apoio pequeno">${arquivo.name}, ${tamanho(arquivo.size)}</p><p class="pequeno">Confira se dá para ler tudo.</p><div class="acoes"><label class="botao leve" for="${campo.id}">Trocar</label><button type="button" class="botao leve" data-acao="tirarAnexo">Remover</button></div></div>`.s
  } catch (e) {
    if (anexos.get(campo) !== espera) return
    campo.dataset.falhou = '1'
    eventoTecnico('anexo_falhou',ref)
    anexos.delete(campo)
    campo.value = ''
    caixa.classList.remove('cheio')
    area.innerHTML = html`<p class="erro">${e.message} Código ${ref}</p>`.s
  }
}
document.addEventListener('change', (e) => { if (e.target.matches?.('[data-anexo] input[type=file]')) anexar(e.target) })
acoes.tirarAnexo = (_, b) => {
  const campo = b.closest('[data-anexo]').querySelector('input[type=file]')
  campo.value = ''
  campo.dispatchEvent(new Event('change', { bubbles: true }))
  campo.focus()
}
// Dados do formulário com o arquivo já preparado no lugar do original.
async function dadosDe(formulario) {
  const d = new FormData(formulario)
  for (const campo of formulario.querySelectorAll('[data-anexo] input[type=file]')) {
    const a = await anexos.get(campo)
    if (a) d.set(campo.name, a.arquivo, a.arquivo.name)
  }
  return d
}

// ---- Comprovantes das apostas e imagem ampliada
const galeria = (arquivos, sufixo = '', extra = () => '') => arquivos.length > 0 && html`<ul class="galeria">${arquivos.map((a, i) => {
  const url = '/api/game-receipt/' + a.id + sufixo
  return html`<li>${a.image
    ? html`<button type="button" class="ver" data-acao="ampliar" aria-label="Ampliar o comprovante ${i + 1}"><img src="${url}" alt="Comprovante da aposta ${i + 1}" loading="lazy"></button>`
    : html`<a class="folha-pdf" href="${url}" target="_blank" rel="noopener">PDF<span>Abrir</span></a>`}${extra(a)}</li>`
})}</ul>`
acoes.ampliar = (_, b) => {
  const img = b.querySelector('img')
  const grande = $('visorImagem')
  grande.src = img.src
  grande.alt = img.alt
  $('visor').classList.remove('real')
  $('visor').showModal()
}
$('visor').onclick = (e) => {
  if (e.target === $('visorImagem')) return $('visor').classList.toggle('real')
  $('visor').close()
}
