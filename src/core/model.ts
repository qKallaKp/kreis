// Модель данных Крайса: журнал подписанных правок и вывод состояния доски.
// Каждая правка (Op) — неизменяемая запись автора с порядковым номером seq.
// Состояние доски — результат последовательного применения правок в детерминированном порядке.

export type OpType =
  | 'board.create'
  | 'member.add'
  | 'invite.create'
  | 'column.create'
  | 'card.create'
  | 'card.move'
  | 'card.comment'

export interface Op {
  id: string // `${author}:${seq}`
  board: string
  author: string // peerId автора (публичный ключ)
  seq: number // номер правки у этого автора, с 1
  ts: number // время автора, мс
  type: OpType
  data: any
  seen?: VV // что автор видел в момент правки (для поиска конфликтов)
  sig: string // подпись base64
}

export type VV = Record<string, number> // version vector: автор -> последний seq

export interface Member { peer: string; name: string; color: string; rights: 'full' | 'normal'; addedBy: string; ts: number }
export interface Column { id: string; title: string; order: number; final?: boolean }
export interface Comment { op: string; author: string; text: string; ts: number }
export interface Card {
  id: string
  num: string
  title: string
  column: string
  author: string
  ts: number
  movedTs: number
  ops: string[] // id правок, которые касаются карточки
  comments: Comment[]
  conflict?: { a: string; b: string } // два параллельных переноса
}
export interface Invite { hash: string; exp: number; rights: 'full' | 'normal'; by: string }
export interface BoardState {
  id: string
  name: string
  prefix: string
  createdBy: string
  members: Record<string, Member>
  columns: Column[]
  cards: Record<string, Card>
  invites: Invite[]
  usedInvites: Set<string>
}

const COLORS = ['Blue', 'Pink', 'Green', 'Amber']

export function opOrder(a: Op, b: Op): number {
  return a.ts - b.ts || (a.author < b.author ? -1 : a.author > b.author ? 1 : a.seq - b.seq)
}

export function covers(vv: VV | undefined, op: { author: string; seq: number }): boolean {
  return !!vv && (vv[op.author] || 0) >= op.seq
}

export function vvOf(ops: Op[]): VV {
  const vv: VV = {}
  for (const o of ops) vv[o.author] = Math.max(vv[o.author] || 0, o.seq)
  return vv
}

export function mergeVV(a: VV, b: VV): VV {
  const r: VV = { ...a }
  for (const k in b) r[k] = Math.max(r[k] || 0, b[k])
  return r
}

export function prefixOf(name: string): string {
  const letters = name.replace(/[«»"']/g, '').split(/\s+/).filter(Boolean)
  const raw = letters.length >= 2 ? letters[0][0] + letters[1][0] : (letters[0] || 'КР').slice(0, 2)
  return raw.toUpperCase()
}

// Правки применяются по порядку. Права проверяются здесь же: правка от не-участника игнорируется.
export function deriveState(ops: Op[]): BoardState | null {
  const sorted = [...ops].sort(opOrder)
  let st: BoardState | null = null
  const authorCount: Record<string, number> = {}
  for (const op of sorted) {
    if (op.type === 'board.create') {
      if (st) continue
      st = {
        id: op.board,
        name: op.data.name,
        prefix: op.data.prefix || prefixOf(op.data.name),
        createdBy: op.author,
        members: { [op.author]: { peer: op.author, name: op.data.ownerName, color: COLORS[0], rights: 'full', addedBy: op.author, ts: op.ts } },
        columns: (op.data.columns as string[]).map((t, i, arr) => ({ id: 'c' + i, title: t, order: i, final: i === arr.length - 1 })),
        cards: {},
        invites: [],
        usedInvites: new Set(),
      }
      continue
    }
    if (!st) continue
    const me = st.members[op.author]
    if (!me) continue // правки от чужих не принимаем
    switch (op.type) {
      case 'member.add': {
        const d = op.data
        // добавлять может участник с полными правами или любой участник по действующему приглашению
        const inv = d.invite ? st.invites.find((i) => i.hash === d.invite) : null
        const allowed = me.rights === 'full' || (inv && !st.usedInvites.has(inv.hash) && op.ts <= inv.exp)
        if (!allowed || st.members[d.peer]) break
        if (inv) st.usedInvites.add(inv.hash)
        st.members[d.peer] = { peer: d.peer, name: d.name, color: COLORS[Object.keys(st.members).length % COLORS.length], rights: inv ? inv.rights : d.rights || 'normal', addedBy: op.author, ts: op.ts }
        break
      }
      case 'invite.create':
        st.invites.push({ hash: op.data.hash, exp: op.data.exp, rights: op.data.rights || 'normal', by: op.author })
        break
      case 'column.create':
        if (me.rights !== 'full') break
        st.columns.splice(st.columns.length - 1, 0, { id: op.data.id, title: op.data.title, order: st.columns.length - 1 })
        st.columns.forEach((c, i) => (c.order = i))
        break
      case 'card.create': {
        authorCount[op.author] = (authorCount[op.author] || 0) + 1
        const idx = Object.keys(st.members).indexOf(op.author) + 1
        st.cards[op.data.id] = {
          id: op.data.id,
          num: `${st.prefix}-${idx}${String(authorCount[op.author]).padStart(2, '0')}`,
          title: op.data.title,
          column: op.data.column || st.columns[0]?.id,
          author: op.author,
          ts: op.ts,
          movedTs: op.ts,
          ops: [op.id],
          comments: [],
        }
        break
      }
      case 'card.move': {
        const c = st.cards[op.data.id]
        if (!c) break
        // конфликт: последний перенос сделан без знания о предыдущем переносе другого автора
        const prevMove = c.ops.map((id) => sorted.find((o) => o.id === id)).filter((o) => o && o.type === 'card.move').pop() as Op | undefined
        if (prevMove && prevMove.author !== op.author && !covers(op.seen, prevMove) && prevMove.data.column !== op.data.column) {
          c.conflict = { a: prevMove.id, b: op.id }
        } else {
          c.conflict = undefined
        }
        c.column = op.data.column
        c.movedTs = op.ts
        c.ops.push(op.id)
        break
      }
      case 'card.comment': {
        const c = st.cards[op.data.id]
        if (!c) break
        c.comments.push({ op: op.id, author: op.author, text: op.data.text, ts: op.ts })
        c.ops.push(op.id)
        break
      }
    }
  }
  return st
}

// Доставка: для каждой карточки — кому из участников не дошли её правки.
// known: что известно о наборе правок каждого участника (их VV), включая себя.
export type Delivery = { state: 'ok' } | { state: 'own' } | { state: 'part'; missing: string[] } | { state: 'conflict'; who: string[] }

export function deliveryOf(card: Card, st: BoardState, ops: Map<string, Op>, me: string, known: Record<string, VV>): Delivery {
  if (card.conflict) {
    const a = ops.get(card.conflict.a), b = ops.get(card.conflict.b)
    return { state: 'conflict', who: [a?.author, b?.author].filter(Boolean) as string[] }
  }
  const others = Object.keys(st.members).filter((p) => p !== me)
  if (!others.length) return { state: 'ok' }
  const missing = new Set<string>()
  let anyMineOnlyHere = false
  for (const id of card.ops) {
    const op = ops.get(id)
    if (!op) continue
    const lacking = others.filter((p) => p !== op.author && !covers(known[p], op))
    lacking.forEach((p) => missing.add(p))
    if (op.author === me && lacking.length === others.length) anyMineOnlyHere = true
  }
  if (!missing.size) return { state: 'ok' }
  if (anyMineOnlyHere && missing.size === others.length) return { state: 'own' }
  return { state: 'part', missing: [...missing] }
}
