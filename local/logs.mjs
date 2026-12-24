import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'

const prazo = 30*86400000
const rotas = new Set('overview follow split closing bets setup login logout join feedback mine admin export admins password delete-group groups prize settings invite plans paid reject participant-place purchases purchases/remove purchases/file purchases/file/remove close reopen purge-receipts logs evento'.split(' '))
const eventos = new Map(Object.entries({
  anexo_inicio:'DEBUG',anexo_pronto:'DEBUG',anexo_falhou:'WARN',envio_inicio:'INFO',
  formulario_invalido:'WARN',envio_falhou:'WARN',sem_resposta:'WARN',consulta_envio:'DEBUG',recuperado:'INFO',
  confirmado:'INFO',erro_js:'ERROR',promessa_rejeitada:'ERROR'
}))
function rota(url){
  const p=url.split('?')[0]
  if(p==='/') return 'inicio'
  if(!p.startsWith('/api/')) return 'outro'
  const r=p.slice(5)
  return rotas.has(r)?r:['attachment','game-receipt','reveal-pix'].find(x=>r.startsWith(x+'/')) || 'outro'
}
export function abrirLogs(pasta){
  const db=new DatabaseSync(join(pasta,'logs.sqlite'))
  db.exec('PRAGMA secure_delete=ON; PRAGMA max_page_count=32768; CREATE TABLE IF NOT EXISTS eventos(id INTEGER PRIMARY KEY,at INTEGER,nivel TEXT,codigo TEXT,metodo TEXT,rota TEXT,etapa TEXT,status INTEGER,ms INTEGER,navegador TEXT,sistema TEXT); CREATE INDEX IF NOT EXISTS por_data ON eventos(at); CREATE INDEX IF NOT EXISTS por_codigo ON eventos(codigo)')
  const inserir=db.prepare('INSERT INTO eventos VALUES(NULL,?,?,?,?,?,?,?,?,?,?)')
  db.exec('CREATE TABLE IF NOT EXISTS tentativas(codigo TEXT PRIMARY KEY,grupo TEXT,criado INTEGER,busca TEXT,dados TEXT,origem INTEGER); CREATE INDEX IF NOT EXISTS por_grupo ON tentativas(grupo)')
  const salvar=db.prepare('INSERT INTO tentativas VALUES(?,?,?,?,?,?) ON CONFLICT(codigo) DO UPDATE SET busca=excluded.busca,dados=excluded.dados,origem=excluded.origem WHERE tentativas.grupo=excluded.grupo AND tentativas.origem<=excluded.origem')
  const normal=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  const limpar=()=>{
    db.prepare('DELETE FROM eventos WHERE at < ? OR id <= (SELECT max(id)-400000 FROM eventos)').run(Date.now()-prazo)
    db.prepare('DELETE FROM tentativas WHERE criado < ? OR NOT EXISTS(SELECT 1 FROM eventos e WHERE e.codigo=tentativas.codigo)').run(Date.now()-prazo)
  }
  limpar()
  const timer=setInterval(()=>{try{limpar()}catch{}},3600000).unref()
  let proximo=0, limite=0, janela=0
  return {
    fechar(){clearInterval(timer);db.close()},
    removerGrupo(id){try{db.prepare('DELETE FROM tentativas WHERE grupo=?').run(id)}catch{console.warn('Falha ao remover detalhes de suporte')}},
    acompanhar(req,res){
      const inicio=Date.now(), caminho=rota(req.url), ua=String(req.headers['user-agent']||'')
      const navegador=/Edg/i.test(ua)?'Edge':/Firefox|FxiOS/i.test(ua)?'Firefox':/Chrome|CriOS/i.test(ua)?'Chrome':/Safari/i.test(ua)?'Safari':'Outro'
      const sistema=/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iOS':/Windows/i.test(ua)?'Windows':/Macintosh/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'Outro'
      const ref=req.headers['x-tentativa']
      const codigo=['evento','join','mine'].includes(caminho)&&/^[A-F0-9]{16}$/.test(ref||'')?ref:randomBytes(8).toString('hex').toUpperCase()
      res.setHeader('X-Referencia',codigo)
      const gravar=(nivel,etapa,status)=>{
        if(Date.now()<proximo)return
        try{
          inserir.run(Date.now(),nivel,codigo,['GET','POST'].includes(req.method)?req.method:'OUTRO',caminho,etapa,status,Date.now()-inicio,navegador,sistema)
        }catch{
          proximo=Date.now()+60000
          console.warn('Registro técnico indisponível')
        }
      }
      if(caminho==='join') gravar('DEBUG','upload_inicio',0)
      res.once('close',()=>{
        if(caminho==='evento' && res.statusCode===200)return
        const s=res.writableFinished?res.statusCode:499
        gravar(s>=500?'ERROR':s>=400?'WARN':req.method==='GET'?'DEBUG':'INFO',s===499?'interrompido':'resposta',s)
      })
      return {
        upload(){if(caminho==='join') gravar('DEBUG','upload_recebido',0)},
        identificar(g,d){
          try{
            if(!g || !d || !['join','evento'].includes(caminho))return
            const texto=(x,n=60)=>typeof x==='string'?x.trim().slice(0,n):''
            const dados={bolao:g.name,nome:texto(d.name,120),empresa:g.company?texto(d.empresa,100):'',filial:g.company?texto(d.branch):'',setor:g.company?texto(d.sector):'',
              valor:Number.isSafeInteger(d.valor)&&d.valor>0&&d.valor<=100000000?d.valor:null,
              dezenas:Array.isArray(d.numbers)?d.numbers.filter(x=>Number.isInteger(x)&&x>=1&&x<=60).slice(0,6):[],
              pix:d.finalPix?'••••'+texto(d.finalPix,2):'',
              anexo:['selecionado','ausente','recebido','erro','validado'].includes(d.anexo)?d.anexo:'ausente'}
            salvar.run(codigo,g.id,Date.now(),normal([dados.nome,dados.empresa,dados.bolao,dados.filial,dados.setor].join(' ')),JSON.stringify(dados),caminho==='join'?1:0)
          }catch{ /* a inscrição independe do log */ }
        },
        evento(etapa){
          if(!eventos.has(etapa)) return false
          if(Date.now()>janela){janela=Date.now()+60000;limite=0}
          if(++limite>600)return false
          gravar(eventos.get(etapa),etapa,0)
          return true
        }
      }
    },
    listar(p){
      const filtros=['at>=?'],args=[Date.now()-prazo]
      for(const k of ['nivel','codigo','rota','etapa']){
        if(p.get(k)){filtros.push(k+'=?');args.push(p.get(k).slice(0,48))}
      }
      if(p.get('antes')){filtros.push('id<?');args.push(Number(p.get('antes'))||0)}
      if(p.get('busca')){filtros.push('codigo IN (SELECT codigo FROM tentativas WHERE instr(busca,?)>0)');args.push(normal(p.get('busca').slice(0,120)))}
      if(p.get('somente')) filtros.push("codigo IN (SELECT codigo FROM tentativas) AND id=(SELECT max(e.id) FROM eventos e WHERE e.codigo=eventos.codigo" + (p.get('nivel') ? ' AND e.nivel=eventos.nivel' : '') + (p.get('rota') ? ' AND e.rota=eventos.rota' : '') + ")")
      const detalhes=db.prepare('SELECT dados FROM tentativas WHERE codigo=? AND criado>=?')
      const falha=db.prepare("SELECT etapa FROM eventos WHERE codigo=? AND etapa IN ('formulario_invalido','sem_resposta','envio_falhou') ORDER BY CASE etapa WHEN 'sem_resposta' THEN 0 ELSE 1 END LIMIT 1")
      const retorno=db.prepare("SELECT status FROM eventos WHERE codigo=? AND rota='join' AND etapa IN ('resposta','interrompido') ORDER BY id DESC LIMIT 1")
      return db.prepare('SELECT * FROM eventos WHERE '+filtros.join(' AND ')+' ORDER BY id DESC LIMIT 100').all(...args).map(x=>{
        const t=detalhes.get(x.codigo,Date.now()-prazo)
        if(t){
          x.pessoa=JSON.parse(t.dados)
          const s=retorno.get(x.codigo)?.status
          x.resultado=s===201?'Inscrição salva':s===200?'Já registrada':s===499?'Conexão interrompida':s?'Erro HTTP '+s:({formulario_invalido:'Verificar preenchimento',sem_resposta:'Falha de conexão',envio_falhou:'Falha no envio'})[falha.get(x.codigo)?.etapa] || 'Sem confirmação do servidor'
        }
        return x
      })
    }
  }
}
