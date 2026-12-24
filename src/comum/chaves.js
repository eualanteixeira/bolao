function cnpjPix(s) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(s) || /^(\d)\1+$/.test(s)) return false
  return [12,13].every(n=>{
    const r = [...s.slice(0,n)].reduce((a,c,i)=>a+(c.charCodeAt(0)-48)*(2+(n-1-i)%8),0)%11
    return Number(s[n]) === (r<2 ? 0 : 11-r)
  })
}
function tipoDaChave(s) {
  s = s.trim()
  if (!s) return ''
  if (s.includes('@')) return 'email'
  if (s.startsWith('+')) return 'tel'
  if (s.length === 36) return 'evp'
  if (/^[A-Za-z0-9]{12}\d{2}$/.test(s) || s.includes('/')) return 'cnpj'
  if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(s) || cpfPix(s)) return 'cpf'
  return ''
}
function validarChavePix(tipo,entrada) {
  const s = entrada.trim()
  if (tipo === 'email') {
    const v = s.toLowerCase()
    return v.length<=77 && /^[a-z0-9.!#$'*+\/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(v) ? v : ''
  }
  if (tipo === 'tel') {
    const v = s.replace(/[ ()-]/g,'')
    return /^\+[1-9]\d{1,14}$/.test(v) && (!v.startsWith('+55') || /^\+55[1-9]\d9\d{8}$/.test(v)) ? v : ''
  }
  if (tipo === 'evp') return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : ''
  if (tipo === 'cpf') {
    const v = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(s) ? s.replace(/\D/g,'') : s
    return cpfPix(v) ? v : ''
  }
  if (tipo === 'cnpj') {
    const v = /^[a-z0-9]{2}\.[a-z0-9]{3}\.[a-z0-9]{3}\/[a-z0-9]{4}-\d{2}$/i.test(s) ? s.replace(/[.\/-]/g,'') : s
    return cnpjPix(v.toUpperCase()) ? v.toUpperCase() : ''
  }
  return ''
}
function cpfPix(s) {
  return /^\d{11}$/.test(s) && !/^(\d)\1+$/.test(s) && [9,10].every(n =>
    [...s.slice(0,n)].reduce((a,c,i)=>a+Number(c)*(n+1-i),0)*10%11%10 === Number(s[n]))
}
