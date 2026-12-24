// Adaptador de D1 e R2 para SQLite. Na VPS, quem recebe a internet é o túnel ou o proxy, nunca esta porta.
import worker from '../worker/index.js'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const raiz = fileURLToPath(new URL('../', import.meta.url))

export function abrirBanco(arquivo, { ate = '9999' } = {}) {
  const sql = new DatabaseSync(arquivo)
  sql.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS local_migrations (filename TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS local_receipts (key TEXT PRIMARY KEY, body BLOB NOT NULL);`)
  const atomico = (fn) => {
    sql.exec('BEGIN IMMEDIATE')
    try { const v = fn(); sql.exec('COMMIT'); return v } catch (e) { sql.exec('ROLLBACK'); throw e }
  }
  const aplicadas = []
  for (const f of readdirSync(join(raiz, 'drizzle')).filter((x) => x.endsWith('.sql') && x.slice(0, 4) <= ate).sort()) {
    atomico(() => {
      if (sql.prepare('SELECT 1 FROM local_migrations WHERE filename=?').get(f)) return
      sql.exec(readFileSync(join(raiz, 'drizzle', f), 'utf8'))
      sql.prepare('INSERT INTO local_migrations VALUES (?)').run(f)
      aplicadas.push(f)
    })
  }
  return { sql, atomico, aplicadas }
}
export function criarAmbiente({ sql, atomico }, token) {
  return {
    ADMIN_SETUP_TOKEN: token,
    excluirBolao(id, revision, nome) {
      return atomico(() => {
        if (!sql.prepare('SELECT 1 FROM boloes WHERE id=? AND revision=? AND name=?').get(id, revision, nome)) return false
        sql.prepare(`DELETE FROM local_receipts WHERE key IN (
          SELECT attachment_key FROM participants WHERE bolao_id=?
          UNION SELECT receipt_key FROM purchases WHERE bolao_id=?
          UNION SELECT file_key FROM purchase_files JOIN purchases ON purchases.id=purchase_id WHERE bolao_id=?
        ) OR instr(key,?)=1 OR instr(key,?)=1`).run(id,id,id,'games/'+id+'/','receipts/'+id+'/')
        sql.prepare('DELETE FROM purchase_files WHERE purchase_id IN (SELECT id FROM purchases WHERE bolao_id=?)').run(id)
        for (const tabela of ['feedback','closings','purchases','game_plans','plan_settings','admin_groups','participants','audit_log']) {
          sql.prepare('DELETE FROM ' + tabela + ' WHERE bolao_id=?').run(id)
        }
        return sql.prepare('DELETE FROM boloes WHERE id=?').run(id).changes === 1
      })
    },
    DB: {
      prepare(texto) {
        const s = sql.prepare(texto)
        let args = []
        return {
          bind(...v) { args = v; return this },
          async first() { return s.get(...args) ?? null },
          async all() { return { results: s.all(...args) } },
          async run() { return this.agora() },
          agora() { return { meta: s.run(...args) } },
        }
      },
      async batch(cs) { return atomico(() => cs.map((c) => c.agora())) },
    },
    BUCKET: {
      async put(k, b) { sql.prepare('INSERT INTO local_receipts(key,body) VALUES(?,?)').run(k, b) },
      async get(k) { return sql.prepare('SELECT body FROM local_receipts WHERE key=?').get(k) || null },
      async delete(k) { sql.prepare('DELETE FROM local_receipts WHERE key=?').run(k) },
    },
  }
}
// Com "publico" (https://endereço), atende o site publicado atrás da Cloudflare. Sem ele, só este computador.
export function servir(env, porta, publico = null, escuta = '127.0.0.1') {
  let host, origem, cookie
  const servidor = createServer(async (req, res) => {
    try {
      const registro = env.logs?.acompanhar(req,res)
      if (req.headers.host !== host || !req.url.startsWith('/') || req.url.startsWith('//')) { res.writeHead(403); return res.end() }
      if (!['GET', 'POST'].includes(req.method)) { res.writeHead(405); return res.end() }
      const partes = []
      let tamanho = 0
      for await (const p of req) {
        tamanho += p.length
        if (tamanho > 6 * 1024 * 1024) { res.writeHead(413, { 'content-type': 'application/json', connection: 'close' }); return res.end(JSON.stringify({ error: 'Arquivo muito grande.' })) }
        partes.push(p)
      }
      registro?.upload()
      const headers = new Headers({ 'cf-connecting-ip': (publico && req.headers['cf-connecting-ip']) || '127.0.0.1' })
      const c = (req.headers.cookie || '').split(';').map((x) => x.trim()).find((x) => x.startsWith(cookie))
      if (c) headers.set('cookie', '__Host-bolao=' + c.slice(cookie.length))
      for (const k of ['content-type', 'origin']) if (req.headers[k]) headers.set(k, req.headers[k])
      const r = await worker.fetch(new Request(origem + req.url, { method: req.method, headers, body: partes.length ? Buffer.concat(partes) : undefined }), registro ? { ...env, registro } : env)
      const saida = Object.fromEntries(r.headers)
      // HTTP em loopback não aceita cookie Secure. O Worker hospedado mantém Secure e __Host-.
      if (saida['set-cookie'] && !publico) saida['set-cookie'] = saida['set-cookie'].replace('__Host-bolao=', cookie).replace('; Secure;', ';')
      res.writeHead(r.status, saida)
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch (e) {
      console.error('Erro ao processar requisição')
      res.writeHead(500, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Falha no servidor. Tente de novo.' }))
    }
  })
  return new Promise((ok, falhou) => {
    servidor.once('error', falhou)
    servidor.listen(porta, escuta, () => {
      const local = '127.0.0.1:' + servidor.address().port
      host = publico ? new URL(publico).host : local
      origem = publico || 'http://' + local
      cookie = publico ? '__Host-bolao=' : 'bolao_local_' + servidor.address().port + '='
      ok({ servidor, origem })
    })
  })
}
