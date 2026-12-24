// Dados do painel e exportação CSV, sempre restritos aos bolões permitidos.
import { Falha, limpo, q, json } from './base.js'
import { exigirGrupo, podeVer } from './acesso.js'
import { VALOR, semAcento } from './grupos.js'
import { nomeDoSistema } from './ajustes.js'

export function mascarar(pix) {
  const s = String(pix || '')
  if (s.length <= 4) return '••••'
  return s.slice(0, 2) + '•••••' + s.slice(-2)
}

export async function painel(env, me) {
  const todos = async (sql) => (await env.DB.prepare(sql).all()).results
  const dono = me.role === 'owner'
  const [groups, participants, plans, settings, purchases, arquivos, closings, admins, vinculos, audit, brand, feedback] = await Promise.all([
    todos('SELECT id,name,branch,sector,deadline,pix_key,pix_holder,pix_city,pix_bank,invite,legacy_link,revision,closed_at,prize_estimate,prize_won,prize_won_at,company,quota FROM boloes ORDER BY name'),
    todos(`SELECT id,bolao_id,name,branch,sector,pix,amount,numbers,attachment_key IS NOT NULL AS has_attachment,attachment_type,paid,created,paid_at,received_amount,${VALOR} AS counted,pix_txid,confirmed_by,rejected_at,rejected_by,rejected_reason,CASE WHEN receipt_hash IS NULL THEN 0 ELSE (SELECT COUNT(*) FROM participants d WHERE d.receipt_hash=participants.receipt_hash AND d.id<>participants.id AND d.rejected_at IS NULL) END AS duplicates FROM participants ORDER BY created DESC,id`),
    todos('SELECT * FROM game_plans ORDER BY numbers_count'),
    todos('SELECT * FROM plan_settings'),
    todos('SELECT id,bolao_id,description,games,amount,created,created_by FROM purchases WHERE removed=0 ORDER BY created,id'),
    todos('SELECT id,purchase_id,file_type,shared FROM purchase_files ORDER BY created,id'),
    todos('SELECT id,bolao_id,version,created,created_by,snapshot FROM closings ORDER BY version DESC'),
    dono ? todos('SELECT id,name,email,role,active FROM admins ORDER BY name') : [],
    dono ? todos('SELECT * FROM admin_groups') : [],
    dono ? todos('SELECT at,admin_name,bolao_id,action,detail FROM audit_log ORDER BY at DESC LIMIT 200') : [],
    nomeDoSistema(env),
    todos('SELECT bolao_id,score,suggestion FROM feedback ORDER BY id'),
  ])
  const meu = (x) => podeVer(me, x.bolao_id)
  return json({
    feedback: feedback.filter(meu),
    groups: groups.filter((g) => podeVer(me, g.id)),
    participants: participants.filter(meu).map((p) => ({ ...p, pix: mascarar(p.pix) })),
    plans: plans.filter(meu),
    settings: settings.filter(meu),
    purchases: purchases.filter(meu).map((c) => ({
      ...c,
      games: JSON.parse(c.games),
      files: arquivos.filter((f) => f.purchase_id === c.id).map((f) => ({ id: f.id, image: String(f.file_type).startsWith('image/'), shared: f.shared })),
    })),
    closings: closings.filter(meu).map(({ snapshot, ...f }) => {
      const { collected, spent, leftover, confirmed, pending } = JSON.parse(snapshot)
      return { ...f, collected, spent, leftover, confirmed, pending }
    }),
    admins: admins.map((a) => ({ ...a, groups: vinculos.filter((v) => v.admin_id === a.id).map((v) => v.bolao_id) })),
    audit,
    brand,
    me: { id: me.id, name: me.name, email: me.email, role: me.role },
    now: Date.now(),
  })
}

export async function exportarCsv(env, url, me) {
  const p = url.searchParams
  const grupo = limpo(p.get('group'))
  const status = p.get('status')
  const busca = semAcento(limpo(p.get('q')))
  if (grupo) exigirGrupo(me, grupo)
  const fuso = Math.max(-840, Math.min(840, Number(p.get('tz')) || 0)) // minutos, como em getTimezoneOffset
  const linhas = (
    await env.DB.prepare(`SELECT p.*,${VALOR} AS counted,g.name AS grupo FROM participants p JOIN boloes g ON g.id=p.bolao_id ORDER BY g.name,p.created,p.id`).all()
  ).results.filter(
    (x) => podeVer(me, x.bolao_id) && (!grupo || x.bolao_id === grupo) && (status === 'paid' ? x.paid : status === 'pending' ? !x.paid && x.rejected_at === null : status === 'rejected' ? x.rejected_at !== null : true) && (!busca || semAcento([x.name, x.branch, x.sector].join(' ')).includes(busca)),
  )
  const data = (ms) => (ms ? new Date(ms - fuso * 60000).toISOString().slice(0, 16).replace(/(\d+)-(\d+)-(\d+)T/, '$3/$2/$1 ') : '')
  const valor = (c) => (c / 100).toFixed(2).replace('.', ',')
  // O apóstrofo impede que a planilha execute um nome como fórmula.
  const celula = (v) => '"' + String(v ?? '').replace(/^(?=[=+@\-\t\r])/, "'").replace(/"/g, '""') + '"'
  const csv =
    '\ufeff' +
    [
      ['Bolão', 'Participante', 'Filial', 'Setor', 'Valor informado', 'Valor confirmado', 'Pagamento', 'Palpite', 'Inscrição', 'Confirmação', 'Motivo da recusa'],
      ...linhas.map((x) => [x.grupo, x.name, x.branch, x.sector, valor(x.amount), x.paid ? valor(x.counted) : '', x.paid ? 'Confirmado' : x.rejected_at !== null ? 'Recusado' : 'Pendente', JSON.parse(x.numbers).map((n) => String(n).padStart(2, '0')).join(' '), data(x.created), data(x.paid_at), x.rejected_reason]),
    ].map((r) => r.map(celula).join(';')).join('\r\n')
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="participacoes.csv"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}
