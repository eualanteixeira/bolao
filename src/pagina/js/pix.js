// DDI: libphonenumber-js 1.11.20, metadata.min.json
const ddiPix = {"AC": "247", "AD": "376", "AE": "971", "AF": "93", "AG": "1", "AI": "1", "AL": "355", "AM": "374", "AO": "244", "AR": "54", "AS": "1", "AT": "43", "AU": "61", "AW": "297", "AX": "358", "AZ": "994", "BA": "387", "BB": "1", "BD": "880", "BE": "32", "BF": "226", "BG": "359", "BH": "973", "BI": "257", "BJ": "229", "BL": "590", "BM": "1", "BN": "673", "BO": "591", "BQ": "599", "BR": "55", "BS": "1", "BT": "975", "BW": "267", "BY": "375", "BZ": "501", "CA": "1", "CC": "61", "CD": "243", "CF": "236", "CG": "242", "CH": "41", "CI": "225", "CK": "682", "CL": "56", "CM": "237", "CN": "86", "CO": "57", "CR": "506", "CU": "53", "CV": "238", "CW": "599", "CX": "61", "CY": "357", "CZ": "420", "DE": "49", "DJ": "253", "DK": "45", "DM": "1", "DO": "1", "DZ": "213", "EC": "593", "EE": "372", "EG": "20", "EH": "212", "ER": "291", "ES": "34", "ET": "251", "FI": "358", "FJ": "679", "FK": "500", "FM": "691", "FO": "298", "FR": "33", "GA": "241", "GB": "44", "GD": "1", "GE": "995", "GF": "594", "GG": "44", "GH": "233", "GI": "350", "GL": "299", "GM": "220", "GN": "224", "GP": "590", "GQ": "240", "GR": "30", "GT": "502", "GU": "1", "GW": "245", "GY": "592", "HK": "852", "HN": "504", "HR": "385", "HT": "509", "HU": "36", "ID": "62", "IE": "353", "IL": "972", "IM": "44", "IN": "91", "IO": "246", "IQ": "964", "IR": "98", "IS": "354", "IT": "39", "JE": "44", "JM": "1", "JO": "962", "JP": "81", "KE": "254", "KG": "996", "KH": "855", "KI": "686", "KM": "269", "KN": "1", "KP": "850", "KR": "82", "KW": "965", "KY": "1", "KZ": "7", "LA": "856", "LB": "961", "LC": "1", "LI": "423", "LK": "94", "LR": "231", "LS": "266", "LT": "370", "LU": "352", "LV": "371", "LY": "218", "MA": "212", "MC": "377", "MD": "373", "ME": "382", "MF": "590", "MG": "261", "MH": "692", "MK": "389", "ML": "223", "MM": "95", "MN": "976", "MO": "853", "MP": "1", "MQ": "596", "MR": "222", "MS": "1", "MT": "356", "MU": "230", "MV": "960", "MW": "265", "MX": "52", "MY": "60", "MZ": "258", "NA": "264", "NC": "687", "NE": "227", "NF": "672", "NG": "234", "NI": "505", "NL": "31", "NO": "47", "NP": "977", "NR": "674", "NU": "683", "NZ": "64", "OM": "968", "PA": "507", "PE": "51", "PF": "689", "PG": "675", "PH": "63", "PK": "92", "PL": "48", "PM": "508", "PR": "1", "PS": "970", "PT": "351", "PW": "680", "PY": "595", "QA": "974", "RE": "262", "RO": "40", "RS": "381", "RU": "7", "RW": "250", "SA": "966", "SB": "677", "SC": "248", "SD": "249", "SE": "46", "SG": "65", "SH": "290", "SI": "386", "SJ": "47", "SK": "421", "SL": "232", "SM": "378", "SN": "221", "SO": "252", "SR": "597", "SS": "211", "ST": "239", "SV": "503", "SX": "1", "SY": "963", "SZ": "268", "TA": "290", "TC": "1", "TD": "235", "TG": "228", "TH": "66", "TJ": "992", "TK": "690", "TL": "670", "TM": "993", "TN": "216", "TO": "676", "TR": "90", "TT": "1", "TV": "688", "TW": "886", "TZ": "255", "UA": "380", "UG": "256", "US": "1", "UY": "598", "UZ": "998", "VA": "39", "VC": "1", "VE": "58", "VG": "1", "VI": "1", "VN": "84", "VU": "678", "WF": "681", "WS": "685", "XK": "383", "YE": "967", "YT": "262", "ZA": "27", "ZM": "260", "ZW": "263"}

function telefonePix(s, pais) {
  let n = s.trim().replace(/[()\s-]/g,'')
  const prefixo = '+' + ddiPix[pais]
  if (!ddiPix[pais]) return ''
  if (pais === 'BR' && /^55\d{11}$/.test(n)) n = '+' + n
  if (!n.startsWith('+')) n = prefixo+n
  if (!n.startsWith(prefixo) || !/^\+[1-9]\d{7,14}$/.test(n)) return ''
  if (pais === 'BR' && !/^\+55[1-9]\d9\d{8}$/.test(n)) return ''
  return n
}
function configurarCelularPix() {
  const chave = $('dialogo').querySelector('[name=pix]'), tipo = $('tipoPix'), pais = $('paisPix')
  const nomes = new Intl.DisplayNames(['pt-BR'],{type:'region'})
  const lista = Object.keys(ddiPix).sort((a,b)=>nomes.of(a).localeCompare(nomes.of(b),'pt-BR'))
  for (const sigla of lista) pais.add(new Option(nomes.of(sigla)+' (+'+ddiPix[sigla]+')',sigla))
  pais.value = 'BR'
  const campos = {
    tel:['Celular com DDD','(11) 91234-5678','tel'],
    cpf:['CPF do titular','000.000.000-00','numeric'],
    cnpj:['CNPJ da empresa','00.000.000/0000-00','text'],
    email:['E-mail cadastrado no Pix','nome@exemplo.com','email'],
    evp:['Chave aleatória do banco','Cole os 36 caracteres, incluindo os hífens','text']
  }
  const n = chave.value.trim()
  tipo.value = tipoDaChave(n) || (telefonePix(n,'BR') ? 'tel' : '')
  if (n.startsWith('+')) pais.value = lista.find(x=>n.startsWith('+'+ddiPix[x])) || 'BR'
  const atualizar = () => {
    const celular = tipo.value === 'tel'
    $('areaDDI').hidden = !celular
    const [nome,exemplo,modo] = campos[tipo.value] || ['Chave Pix','Selecione o tipo da chave','text']
    chave.labels[0].textContent = nome
    chave.placeholder = exemplo
    chave.inputMode = modo
    chave.readOnly = !tipo.value && !chave.value
    chave.required = !!tipo.value
    $('c-pixHolder').labels[0].textContent = tipo.value === 'cnpj' ? 'Razão social do titular' : 'Nome completo do titular'
    const v = celular ? telefonePix(chave.value,pais.value) : ''
    $('previaPix').textContent = celular ? (v ? 'Chave que será salva: '+v : 'Confira o país e informe o número com DDD.') : ''
  }
  tipo.onchange = () => { if (!tipo.value) chave.value = ''; atualizar() }
  pais.onchange = chave.oninput = atualizar
  atualizar()
}
function gerarPix(g, centavos) {
  const limpar = (s,n) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9 ]/g,' ').replace(/ +/g,' ').trim().slice(0,n).trim()
  const nome = limpar(g.pix_holder,25), cidade = limpar(g.pix_city?.split('/')[0],15)
  const chave = validarChavePix(tipoDaChave(g.pix_key),g.pix_key)
  if (!chave) return ''
  if (!nome || !cidade || chave.length > 77) return ''
  if (centavos !== null && (!Number.isSafeInteger(centavos) || centavos < (g.quota || 1) || centavos > 100000000)) return ''
  const campoPix = (id,s) => id + String(s.length).padStart(2,'0') + s
  const base = '000201' + campoPix('26','0014br.gov.bcb.pix'+campoPix('01',chave)) + '520400005303986' +
    (centavos === null ? '' : campoPix('54',(centavos/100).toFixed(2))) + '5802BR' + campoPix('59',nome) + campoPix('60',cidade) + '62070503***6304'
  let crc = 65535
  for (const c of base) {
    crc ^= c.charCodeAt(0) << 8
    for (let i=0;i<8;i++) crc = ((crc << 1) ^ (crc & 32768 ? 0x1021 : 0)) & 65535
  }
  return base + crc.toString(16).toUpperCase().padStart(4,'0')
}
function pixAtual(g) {
  const valor = $('c-amount').value.trim()
  const n = valor ? lerReais(valor) : null
  if (valor && (!n || n < (g.quota || 1) || n > 100000000)) return { erro: 'Confira o valor. Mínimo de ' + reais(g.quota || 1) + '.' }
  return { codigo: gerarPix(g,n), n }
}
function desenharPix(g) {
  const el = $('qrPix')
  if (!el) return
  const { codigo, n, erro } = pixAtual(g)
  if (!codigo) return pintar(el,html`<p class="apoio">${erro || 'QR Code indisponível. Use a chave acima e confira o titular no banco.'}</p>`)
  if (el.dataset.codigo === codigo && el.querySelector('canvas')) return
  pintar(el,html`<div style="text-align:center;margin-top:16px"><b aria-live="polite">${n ? 'Pix de ' + reais(n) : 'Digite o valor no banco'}</b><canvas style="display:block;max-width:100%;height:auto;margin:auto" role="img" aria-label="QR Code Pix"></canvas><button type="button" class="botao forte" data-acao="copiarCodigoPix">Pix Copia e Cola</button><p class="apoio pequeno">Confira o titular, a instituição e o valor no banco antes de confirmar.</p></div>`)
  const qr = qrcode(0,'M')
  qr.addData(codigo)
  qr.make()
  const canvas = el.querySelector('canvas'), largura = qr.getModuleCount(), escala = 5
  canvas.width = canvas.height = (largura + 8)*escala
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle = '#000'
  for (let y=0;y<largura;y++) for (let x=0;x<largura;x++) if (qr.isDark(y,x)) ctx.fillRect((x+4)*escala,(y+4)*escala,escala,escala)
  el.dataset.codigo = codigo
}
