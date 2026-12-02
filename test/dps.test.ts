import { describe, expect, it } from 'vitest'
import { idDps, imovelExigido, type EntradaDps } from '../src/index.js'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import * as pacote from '../src/index.js'
import { montarDps as montarDpsPuro, XSD_DO_AMBIENTE } from '../src/leiaute/atual.js'
import { validarNoXsd, type ConjuntoXsd } from './xsd.js'
import { entradaBase, doPerfil } from './fixtures.js'

// A fixture deriva do perfil o tpAmb (producao = 1, producao-restrita = 2, T0.1 item 7) e o indDest da restrita; os testes de tpAmb e de indDest usam montarDpsPuro.
const montarDps: typeof montarDpsPuro = (e, o) => montarDpsPuro(doPerfil(e, o.ambiente), o)

const P = { ambiente: 'producao' } as const
const R = { ambiente: 'producao-restrita' } as const

/** Valida e, como controle negativo, derruba um elemento obrigatório e exige `valido: false`. */
async function validaEControle(xml: string, c: ConjuntoXsd) {
  expect(await validarNoXsd(xml, c, 'DPS')).toEqual({ valido: true, erros: [] })
  const quebrado = xml.replace(/<dCompet>[^<]*<\/dCompet>/, '')
  expect(quebrado).not.toBe(xml)
  const r = await validarNoXsd(quebrado, c, 'DPS')
  expect(r.valido).toBe(false)
  expect(r.erros.join(' ')).toContain('dCompet')
}

const xmlDe = (e: EntradaDps, o: typeof P | typeof R) => {
  const r = montarDps(e, o)
  if (!r.ok) throw new Error(`montarDps recusou: ${r.motivos.join('; ')}`)
  return r.xml
}

describe('perfis por ambiente (G0 Q5 (a))', () => {
  it.each([
    ['producao', 'v1.01-20260209'],
    ['producao-restrita', 'PRODREST-v1.01-20261124'],
  ] as const)('a DPS base do perfil %s valida no XSD %s', async (ambiente, c) => {
    const r = montarDps(entradaBase, { ambiente })
    expect(r.ok).toBe(true)
    expect(XSD_DO_AMBIENTE[ambiente]).toBe(c)
    await validaEControle((r as any).xml, c)
  })

  it('a DPS do perfil de produção é recusada pelo XSD da restrita (os perfis diferem de fato)', async () => {
    const r = montarDps(entradaBase, P) as any
    const v = await validarNoXsd(r.xml, 'PRODREST-v1.01-20261124', 'DPS')
    expect(v.valido).toBe(false)
    expect(v.erros.join(' ')).toContain('finNFSe')
  })

  it('a DPS do perfil da restrita é recusada pelo XSD de produção (finNFSe não existe lá)', async () => {
    const r = montarDps(entradaBase, R) as any
    expect(r.xml).toContain('<finNFSe>0</finNFSe>')
    expect((await validarNoXsd(r.xml, 'v1.01-20260209', 'DPS')).valido).toBe(false)
  })

  it('finNFSe vem logo após tpEmit na restrita e não existe na produção', () => {
    expect((montarDps(entradaBase, R) as any).xml).toMatch(/<tpEmit>1<\/tpEmit><finNFSe>0<\/finNFSe><cLocEmi>/)
    expect((montarDps(entradaBase, P) as any).xml).not.toContain('finNFSe')
  })

  it('CNPJ do tomador com letra: recusado no perfil de produção, válido no da restrita (G0 Q4)', async () => {
    const e = { ...entradaBase, toma: { ...entradaBase.toma, CNPJ: '12ABC34500019X', CPF: undefined } } as EntradaDps
    expect(montarDps(e, P)).toEqual({ ok: false, motivos: [expect.stringContaining('CNPJ')] })
    await validaEControle((montarDps(e, R) as any).xml, 'PRODREST-v1.01-20261124')
  })

  it('CNPJ do prestador com letra: o Id leva a letra na restrita e a produção recusa', async () => {
    const e = { ...entradaBase, prest: { ...entradaBase.prest, CNPJ: '12ABC34500019X' } } as EntradaDps
    expect(montarDps(e, P)).toEqual({ ok: false, motivos: [expect.stringContaining('prest.CNPJ')] })
    const r = montarDps(e, R) as any
    expect(r.id).toBe('DPS35503082' + '12ABC34500019X' + '00001' + '000000000000001')
    await validaEControle(r.xml, 'PRODREST-v1.01-20261124')
  })

  it('idDps da T1.1 segue recusando letra por padrão', () => {
    const p = { cMun: '3550308', tpInsc: 2 as const, inscricao: '12ABC34500019X', serie: 1, nDPS: 1 }
    expect(() => idDps(p)).toThrow(RangeError)
    expect(idDps(p, { cnpjAlfanumerico: true })).toHaveLength(45)
    expect(() => idDps({ ...p, tpInsc: 1, inscricao: '1234567890A' }, { cnpjAlfanumerico: true })).toThrow(RangeError)
  })

  it('tomador sem xNome: motivo na produção, válido na restrita', async () => {
    const e = { ...entradaBase, toma: { ...entradaBase.toma, xNome: undefined } } as EntradaDps
    expect(montarDps(e, P)).toEqual({ ok: false, motivos: [expect.stringContaining('xNome')] })
    await validaEControle((montarDps(e, R) as any).xml, 'PRODREST-v1.01-20261124')
  })

  it('DPS sem tomador valida nos dois perfis', async () => {
    const { toma: _t, ...semToma } = entradaBase
    await validaEControle(xmlDe(semToma as EntradaDps, P), 'v1.01-20260209')
    await validaEControle(xmlDe(semToma as EntradaDps, R), 'PRODREST-v1.01-20261124')
  })
})

describe('Id, formato e escape', () => {
  it('o Id do infDPS é o idDps e o nDPS sai sem zero à esquerda', () => {
    const r = montarDps({ ...entradaBase, serie: 1, nDPS: 42 }, P) as any
    expect(r.id).toBe('DPS355030821234567800019500001000000000000042')
    expect(r.xml).toContain(`<infDPS Id="${r.id}"`)
    expect(r.xml).toContain('<nDPS>42</nDPS>')
  })

  it('série fora de 1..49999 volta motivo, não lança (E0010)', () => {
    expect(montarDps({ ...entradaBase, serie: 50000 }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('serie')] })
    expect(montarDps({ ...entradaBase, serie: 0 }, R)).toEqual({ ok: false, motivos: [expect.stringContaining('serie')] })
  })

  it('valor em ponto flutuante sai com duas casas', () => {
    const r = montarDps({ ...entradaBase, valores: { ...entradaBase.valores, vServ: 0.1 + 0.2 } }, P) as any
    expect(r.xml).toContain('<vServ>0.30</vServ>')
  })

  it('descrição com & < > e acento escapa e valida', async () => {
    const e = { ...entradaBase, serv: { ...entradaBase.serv, xDescServ: 'Limpeza & cloro <5 kg> — piscina' } }
    const r = montarDps(e, P) as any
    expect(r.xml).toContain('Limpeza &amp; cloro &lt;5 kg&gt; — piscina')
    await validaEControle(r.xml, 'v1.01-20260209')
    await validaEControle(xmlDe(e, R), 'PRODREST-v1.01-20261124')
  })

  it('aspas e apóstrofo escapam; caractere de controle XML volta motivo', () => {
    const r = montarDps({ ...entradaBase, serv: { ...entradaBase.serv, xDescServ: 'a"b\'c' } }, P) as any
    expect(r.xml).toContain('a&quot;b&apos;c')
    expect(montarDps({ ...entradaBase, serv: { ...entradaBase.serv, xDescServ: 'a\u0001b' } }, P)).toEqual({
      ok: false,
      motivos: [expect.stringContaining('serv.xDescServ')],
    })
  })

  it('dhEmi com Z, data impossível ou valor negativo voltam motivo, um por campo', () => {
    expect(montarDps({ ...entradaBase, dhEmi: '2026-11-07T10:00:00Z' }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('dhEmi')] })
    expect(montarDps({ ...entradaBase, dCompet: '2026-02-30' }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('dCompet')] })
    expect(montarDps({ ...entradaBase, valores: { ...entradaBase.valores, vServ: -1 } }, P)).toEqual({
      ok: false,
      motivos: [expect.stringContaining('valores.vServ')],
    })
  })
})

describe('substituição', () => {
  it('leva subst com chSubstda e cMotivo, e valida', async () => {
    const r = montarDps({ ...entradaBase, subst: { chSubstda: '3'.repeat(50), cMotivo: '01', xMotivo: 'Correção do tomador' } }, R) as any
    expect(r.xml).toMatch(/<subst><chSubstda>3{50}<\/chSubstda><cMotivo>01<\/cMotivo>/)
    await validaEControle(r.xml, 'PRODREST-v1.01-20261124')
  })

  it('xMotivo curto volta motivo; com 15 caracteres valida na produção', async () => {
    const e = { ...entradaBase, subst: { chSubstda: '3'.repeat(50), cMotivo: '99' as const, xMotivo: 'curto' } }
    expect(montarDps(e, P)).toEqual({ ok: false, motivos: [expect.stringContaining('subst.xMotivo')] })
    await validaEControle(xmlDe({ ...e, subst: { ...e.subst, xMotivo: 'Motivo com mais de quinze' } }, P), 'v1.01-20260209')
  })
})

describe('regras do item 6 da T0.1 (firmes)', () => {
  it('tpEmit = 1 com xNome ou endereço do prestador: motivo (E0121, E0128)', () => {
    for (const extra of [{ xNome: 'Prestador' }, { end: { cMun: '3550308' } }]) {
      const e = { ...entradaBase, prest: { ...entradaBase.prest, ...extra } } as EntradaDps
      const campo = Object.keys(extra)[0]
      for (const o of [P, R]) {
        expect(montarDps(e, o)).toEqual({ ok: false, motivos: [expect.stringContaining(`prest.${campo}`)] })
      }
    }
  })

  it('ME/EPP sem regApTribSN: motivo (E0166); MEI e não optante com regApTribSN: motivo (E0162)', () => {
    const sem = { ...entradaBase, prest: { ...entradaBase.prest, regTrib: { opSimpNac: 3, regEspTrib: 0 } } } as EntradaDps
    expect(montarDps(sem, P)).toEqual({ ok: false, motivos: [expect.stringContaining('regApTribSN')] })
    expect(montarDps(sem, R)).toEqual({ ok: false, motivos: [expect.stringContaining('regApTribSN')] })
    for (const op of [1, 2]) {
      const com = { ...entradaBase, prest: { ...entradaBase.prest, regTrib: { opSimpNac: op, regApTribSN: 1, regEspTrib: 0 } } } as EntradaDps
      expect(montarDps(com, P)).toEqual({ ok: false, motivos: [expect.stringContaining('regApTribSN')] })
    }
  })

  it('MEI sem regApTribSN valida nos dois perfis', async () => {
    const mei = { ...entradaBase, prest: { ...entradaBase.prest, regTrib: { opSimpNac: 2, regEspTrib: 0 } } } as EntradaDps
    await validaEControle(xmlDe(mei, P), 'v1.01-20260209')
    await validaEControle(xmlDe(mei, R), 'PRODREST-v1.01-20261124')
  })
})

describe('conferência 14: opSimpNac, regApIBSCBSSN, cAtvSN', () => {
  it('opSimpNac = 4 volta motivo nos dois perfis (a enumeração dos dois XSD é 1 a 3)', () => {
    const e = { ...entradaBase, prest: { ...entradaBase.prest, regTrib: { opSimpNac: 4, regApTribSN: 1, regEspTrib: 0 } } } as any
    for (const o of [P, R]) expect(montarDps(e, o)).toEqual({ ok: false, motivos: [expect.stringContaining('opSimpNac')] })
  })

  it.each(['regApIBSCBSSN', 'cAtvSN'])('%s não existe em nenhum dos dois XSD: volta motivo nomeando o elemento', (campo) => {
    const e = { ...entradaBase, prest: { ...entradaBase.prest, regTrib: { ...entradaBase.prest.regTrib, [campo]: '1' } } } as any
    for (const o of [P, R]) expect(montarDps(e, o)).toEqual({ ok: false, motivos: [expect.stringContaining(campo)] })
  })

  it('a DPS nunca leva o grupo IBSCBS (G0-A2 (a))', () => {
    for (const o of [P, R]) expect((montarDps(entradaBase, o) as any).xml).not.toContain('IBSCBS')
  })
})

describe('dedução (Step 1b (ii))', () => {
  const comDeducao = { ...entradaBase, valores: { ...entradaBase.valores, vDedRed: { vDR: 20 } } }

  it('perfil produção leva vDedRed/vDR e valida', async () => {
    const xml = xmlDe(comDeducao, P)
    expect(xml).toContain('<vDedRed><vDR>20.00</vDR></vDedRed>')
    await validaEControle(xml, 'v1.01-20260209')
  })

  it('perfil restrita recusa a dedução nomeando valores.vDedRed (sem correspondência escrita com vAjusteBC)', () => {
    expect(montarDps(comDeducao, R)).toEqual({ ok: false, motivos: [expect.stringContaining('valores.vDedRed')] })
  })
})

describe('demais grupos', () => {
  it('obra (cObra), cTribMun, cNBS, retenções federais e ISS retido validam nos dois perfis', async () => {
    const e: EntradaDps = {
      ...entradaBase,
      serv: { ...entradaBase.serv, cTribMun: '001', cNBS: '115021000', obra: { inscImobFisc: '123', cObra: 'OBRA-1' } },
      valores: {
        ...entradaBase.valores,
        tribMun: { tribISSQN: 1, tpRetISSQN: 2, pAliq: 5 },
        tribFed: { vRetCP: 1.5, vRetIRRF: 2, vRetCSLL: 0.1 + 0.2 },
        totTrib: { indTotTrib: 0 },
      },
    }
    const p = xmlDe(e, P)
    expect(p).toContain('<pAliq>5.00</pAliq>')
    expect(p).toContain('<vRetCSLL>0.30</vRetCSLL>')
    await validaEControle(p, 'v1.01-20260209')
    await validaEControle(xmlDe(e, R), 'PRODREST-v1.01-20261124')
  })

  it('obra com mais de uma escolha volta motivo', () => {
    const e = { ...entradaBase, serv: { ...entradaBase.serv, obra: { cObra: 'X', cCIB: '12345678' } } }
    expect(montarDps(e, P)).toEqual({ ok: false, motivos: [expect.stringContaining('serv.obra')] })
  })
})

describe('validarNoXsd', () => {
  it.each(['v1.01-20260209', 'PRODREST-v1.01-20261124'] as const)(
    'carrega a raiz pedRegEvento em %s e recusa o vazio por elemento ausente, não por schema ilegível',
    async (c) => {
      const r = await validarNoXsd('<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"/>', c, 'pedRegEvento')
      expect(r.valido).toBe(false)
      expect(r.erros.join(' ')).toContain('infPedReg')
    },
  )
})

describe('defeito do XSD de produção em TSSerieDPS', () => {
  it('lido ao pé da letra (^ e $ literais), o XSD de produção recusa qualquer série; o ajuste de test/xsd.ts só tira as âncoras', async () => {
    const xml = xmlDe(entradaBase, P)
    const cru = await validarNoXsd(xml, 'v1.01-20260209', 'DPS', { ajustar: false })
    expect(cru.valido).toBe(false)
    expect(cru.erros).toHaveLength(1)
    expect(cru.erros[0]).toContain('serie')
    expect(await validarNoXsd(xml, 'v1.01-20260209', 'DPS')).toEqual({ valido: true, erros: [] })
  })
})

describe('ordem de cServ difere entre os XSD (quinto ponto, fora do item 8 da T0.1)', () => {
  const e: EntradaDps = { ...entradaBase, serv: { ...entradaBase.serv, cNBS: '115021000' } }

  it('produção: xDescServ antes de cNBS; restrita: cNBS antes de xDescServ', () => {
    expect(xmlDe(e, P)).toMatch(/<xDescServ>[^<]*<\/xDescServ><cNBS>/)
    expect(xmlDe(e, R)).toMatch(/<cNBS>115021000<\/cNBS><xDescServ>/)
  })

  it('controle negativo: a ordem de um perfil no XSD do outro é recusada', async () => {
    // DPS de produção + finNFSe + indDest: só a ordem de cServ a separa da válida na restrita.
    const daProducaoComFin = xmlDe(e, P)
      .replace('<tpEmit>1</tpEmit>', '<tpEmit>1</tpEmit><finNFSe>0</finNFSe>')
      .replace('<serv>', '<indDest>0</indDest><serv>')
    const naRestrita = await validarNoXsd(daProducaoComFin, 'PRODREST-v1.01-20261124', 'DPS')
    expect(naRestrita.valido).toBe(false)
    expect(naRestrita.erros.join(' ')).toMatch(/xDescServ|cNBS/)
    // E a da restrita sem finNFSe nem indDest e com a ordem da produção valida na produção.
    const daRestritaNaOrdemDaProducao = xmlDe(e, R)
      .replace('<finNFSe>0</finNFSe>', '')
      .replace('<indDest>0</indDest>', '')
      .replace(/<cNBS>115021000<\/cNBS>(<xDescServ>[^<]*<\/xDescServ>)/, '$1<cNBS>115021000</cNBS>')
    expect(await validarNoXsd(daRestritaNaOrdemDaProducao, 'v1.01-20260209', 'DPS')).toEqual({ valido: true, erros: [] })
  })
})

describe('arredondamento em centavos', () => {
  it.each([[0.29, '0.29'], [19.99, '19.99'], [0.1 + 0.2, '0.30'], [150, '150.00'], [0, '0.00']])('vServ %s sai %s', (entrada, saida) => {
    const r = montarDps({ ...entradaBase, valores: { ...entradaBase.valores, vServ: entrada } }, P) as any
    expect(r.xml).toContain(`<vServ>${saida}</vServ>`)
  })
})

describe('rodada 1', () => {
  const bruto = (e: EntradaDps, o: typeof P | typeof R) => montarDpsPuro(e, o)

  it('tpAmb diferente do ambiente volta motivo nomeando tpAmb, nas duas direções (T0.1 item 7)', () => {
    expect(bruto({ ...entradaBase, tpAmb: 1, indDest: 0 }, R)).toEqual({ ok: false, motivos: [expect.stringContaining('tpAmb')] })
    expect(bruto({ ...entradaBase, tpAmb: 2 }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('tpAmb')] })
    expect(bruto({ ...entradaBase, tpAmb: 1 }, P).ok).toBe(true)
    expect(bruto({ ...entradaBase, tpAmb: 2, indDest: 0 }, R).ok).toBe(true)
  })

  it('o perfil de produção com tpAmb 1 valida no XSD de produção', async () => {
    const r = bruto({ ...entradaBase, tpAmb: 1 }, P) as any
    expect(r.xml).toContain('<tpAmb>1</tpAmb>')
    await validaEControle(r.xml, 'v1.01-20260209')
  })

  it('cCIB passa pelo escape e pelo controle de caractere', () => {
    const e = (cCIB: string) => ({ ...entradaBase, serv: { ...entradaBase.serv, obra: { cCIB } } })
    const r = montarDps(e('<x/>&a"b'), P) as any
    expect(r.ok).toBe(true)
    expect(r.xml).toContain('<cCIB>&lt;x/&gt;&amp;a&quot;b</cCIB>')
    expect(montarDps(e('1234567\u0001'), P)).toEqual({ ok: false, motivos: [expect.stringContaining('serv.obra.cCIB')] })
    expect(montarDps(e('123'), P)).toEqual({ ok: false, motivos: [expect.stringContaining('serv.obra.cCIB')] })
  })

  it('cCIB com & valida no XSD', async () => {
    await validaEControle(xmlDe({ ...entradaBase, serv: { ...entradaBase.serv, obra: { cCIB: 'A&B12345' } } }, P), 'v1.01-20260209')
  })

  it.each([1.005, 2.675, 1.255])('fração real de centavo (%s) volta motivo nomeando o campo, sem arredondar', (v) => {
    expect(montarDps({ ...entradaBase, valores: { ...entradaBase.valores, vServ: v } }, P)).toEqual({
      ok: false,
      motivos: [expect.stringContaining('valores.vServ')],
    })
    expect(
      montarDps({ ...entradaBase, valores: { ...entradaBase.valores, tribFed: { vRetCP: v } } }, R),
    ).toEqual({ ok: false, motivos: [expect.stringContaining('valores.tribFed.vRetCP')] })
  })

  it('ruído binário (0.1 + 0.2) segue saindo 0.30', () => {
    expect((montarDps({ ...entradaBase, valores: { ...entradaBase.valores, vServ: 0.1 + 0.2 } }, P) as any).xml).toContain('<vServ>0.30</vServ>')
  })

  it('ambiente desconhecido volta motivo nomeando ambiente, não cai na produção', () => {
    expect(montarDpsPuro(entradaBase, { ambiente: 'homologacao' as any })).toEqual({ ok: false, motivos: [expect.stringContaining('ambiente')] })
    expect(montarDpsPuro(entradaBase, {} as any)).toEqual({ ok: false, motivos: [expect.stringContaining('ambiente')] })
  })

  it('surrogate solto volta motivo nomeando o campo', () => {
    expect(montarDps({ ...entradaBase, serv: { ...entradaBase.serv, xDescServ: 'a\uD800b' } }, P)).toEqual({
      ok: false,
      motivos: [expect.stringContaining('serv.xDescServ')],
    })
    expect(montarDps({ ...entradaBase, serv: { ...entradaBase.serv, xDescServ: 'ok 😀' } }, P).ok).toBe(true)
  })

  it.each(['v1.01-20260209', 'PRODREST-v1.01-20261124'])('FONTE.md de %s lista o sha256 de cada .xsd e bate com o disco', (pasta) => {
    const dir = new URL(`../xsd/${pasta}/`, import.meta.url)
    const fonte = readFileSync(new URL('FONTE.md', dir), 'utf8')
    const xsds = readdirSync(dir).filter((n) => n.endsWith('.xsd'))
    expect(xsds.length).toBe(10)
    for (const n of xsds) {
      const sha = createHash('sha256').update(readFileSync(new URL(n, dir))).digest('hex')
      expect(fonte, n).toContain(`\`${sha}\` ${n}`)
    }
  })

  it('o índice exporta montarDps, XSD_DO_AMBIENTE e os tipos públicos', () => {
    expect(typeof pacote.montarDps).toBe('function')
    expect(pacote.XSD_DO_AMBIENTE.producao).toBe('v1.01-20260209')
    const t: [pacote.ResultadoDps?, pacote.EntradaDps?, pacote.Ambiente?] = []
    expect(t).toEqual([])
  })
})

describe('indDest e grupo IBSCBS (XSD PRODREST-v1.01-20261124)', () => {
  const RESTRITA = 'PRODREST-v1.01-20261124' as const
  const IBS = { cIndOp: '020201', CST: '000', cClassTrib: '000001' }
  const naRestrita = (extra: Partial<EntradaDps>) => montarDpsPuro({ ...entradaBase, tpAmb: 2, indDest: 0, ...extra } as EntradaDps, R)

  it('restrita sem indDest: motivo nomeando indDest, nada montado', () => {
    const { indDest: _i, ...sem } = { ...entradaBase, tpAmb: 2 as const, indDest: 0 as const }
    expect(montarDpsPuro(sem as EntradaDps, R)).toEqual({ ok: false, motivos: [expect.stringContaining('indDest: obrigatório')] })
  })

  it('restrita com indDest 0: vai logo depois de toma (e antes de serv) e valida no XSD', async () => {
    const r = naRestrita({}) as any
    expect(r.xml).toMatch(/<\/toma><indDest>0<\/indDest><serv>/)
    await validaEControle(r.xml, RESTRITA)
  })

  it('restrita sem tomador: indDest vem depois de prest e valida', async () => {
    const r = naRestrita({ toma: undefined }) as any
    expect(r.xml).toMatch(/<\/prest><indDest>0<\/indDest><serv>/)
    await validaEControle(r.xml, RESTRITA)
  })

  it('indDest 1 é recusado: o grupo dest não é montado', () => {
    expect(naRestrita({ indDest: 1 as any })).toEqual({ ok: false, motivos: [expect.stringContaining('dest')] })
  })

  it('produção com indDest ou ibsCbs: motivo nomeando o campo (não existe no XSD de produção)', () => {
    expect(montarDpsPuro({ ...entradaBase, tpAmb: 1, indDest: 0 }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('indDest')] })
    expect(montarDpsPuro({ ...entradaBase, tpAmb: 1, ibsCbs: IBS }, P)).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs')] })
  })

  it('restrita com ibsCbs: o grupo vai depois de valores, com cIndOp, CST e cClassTrib, e valida no XSD', async () => {
    const r = naRestrita({ ibsCbs: IBS }) as any
    expect(r.ok).toBe(true)
    expect(r.xml).toMatch(
      /<\/valores><IBSCBS><cIndOp>020201<\/cIndOp><valores><trib><CST>000<\/CST><cClassTrib>000001<\/cClassTrib><\/trib><\/valores><\/IBSCBS><\/infDPS>/,
    )
    await validaEControle(r.xml, RESTRITA)
  })

  it('ibsCbs sem cIndOp valida (opcional no XSD); sem CST ou cClassTrib é recusado nomeando o campo', async () => {
    await validaEControle((naRestrita({ ibsCbs: { CST: '000', cClassTrib: '000001' } }) as any).xml, RESTRITA)
    expect(naRestrita({ ibsCbs: { cIndOp: '020201', cClassTrib: '000001' } as any })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.CST')] })
    expect(naRestrita({ ibsCbs: { cIndOp: '020201', CST: '000' } as any })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.cClassTrib')] })
  })

  it('CST que não é o começo do cClassTrib é recusado (E0959); campo fora da lista também', () => {
    expect(naRestrita({ ibsCbs: { ...IBS, CST: '200' } })).toEqual({ ok: false, motivos: [expect.stringContaining('E0959')] })
    expect(naRestrita({ ibsCbs: { ...IBS, gIBSCBS: {} } as any })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.gIBSCBS')] })
    expect(naRestrita({ ibsCbs: { ...IBS, cIndOp: '20201' } })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.cIndOp')] })
  })

  describe('grupo imovel (E0932, E0938)', () => {
    // Manutenção de piscina: cTribNac 071002 (fora dos subitens de obra da E0932) com cIndOp 020201.
    const servPiscina = { ...entradaBase.serv, cTribNac: '071002' }
    const END = { CEP: '01310100', xLgr: 'Avenida Paulista', nro: '1000', xBairro: 'Bela Vista' }
    const comImovel = (imovel: unknown) => naRestrita({ serv: servPiscina, ibsCbs: { ...IBS, imovel } as any }) as any

    it('cTribNac 071002 com cIndOp 020201 sem o grupo imovel: recusado nomeando a E0932', () => {
      expect(naRestrita({ serv: servPiscina, ibsCbs: IBS })).toEqual({ ok: false, motivos: [expect.stringContaining('E0932')] })
    })

    it('subitem de obra (070201) com cIndOp 020201 não pede o grupo', () => {
      expect((naRestrita({ ibsCbs: IBS }) as any).ok).toBe(true)
    })

    it('imovelExigido responde a E0932 pelos dois códigos', () => {
      expect(imovelExigido('020201', '071002')).toBe(true)
      expect(imovelExigido('020401', '140101')).toBe(true)
      expect(imovelExigido('020201', '070201')).toBe(false)
      expect(imovelExigido('030101', '071002')).toBe(false)
      expect(imovelExigido(undefined, '071002')).toBe(false)
    })

    it('imovel com cMun e uma unidade com endereço: vai depois do cIndOp e antes de valores, e valida no XSD', async () => {
      const r = comImovel({ cMun: '3550308', gUnidImob: [{ end: END }] })
      expect(r.ok).toBe(true)
      expect(r.xml).toContain(
        '<IBSCBS><cIndOp>020201</cIndOp><imovel><cMun>3550308</cMun><gUnidImob><end><CEP>01310100</CEP><xLgr>Avenida Paulista</xLgr><nro>1000</nro><xBairro>Bela Vista</xBairro></end></gUnidImob></imovel><valores>',
      )
      await validaEControle(r.xml, RESTRITA)
    })

    it('unidade com cCIB e inscrição imobiliária valida no XSD', async () => {
      const r = comImovel({ cMun: '3550308', gUnidImob: [{ inscImobFisc: '123.456.789-0', cCIB: 'ABC1234X' }] })
      expect(r.xml).toContain('<gUnidImob><inscImobFisc>123.456.789-0</inscImobFisc><cCIB>ABC1234X</cCIB></gUnidImob>')
      await validaEControle(r.xml, RESTRITA)
    })

    it('imovel sem gUnidImob com cIndOp 020201: recusado nomeando a E0938', () => {
      expect(comImovel({ cMun: '3550308' })).toEqual({ ok: false, motivos: [expect.stringContaining('E0938')] })
    })

    it('unidade com cCIB e end, ou com nenhum, é recusada; campo fora da lista também', () => {
      expect(comImovel({ cMun: '3550308', gUnidImob: [{ cCIB: 'ABC1234X', end: END }] })).toEqual({ ok: false, motivos: [expect.stringContaining('exatamente um de cCIB ou end')] })
      expect(comImovel({ cMun: '3550308', gUnidImob: [{}] })).toEqual({ ok: false, motivos: [expect.stringContaining('exatamente um de cCIB ou end')] })
      expect(comImovel({ cMun: '3550308', gLocacao: {}, gUnidImob: [{ end: END }] })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.imovel.gLocacao')] })
      expect(comImovel({ cMun: '355030', gUnidImob: [{ end: END }] })).toEqual({ ok: false, motivos: [expect.stringContaining('ibsCbs.imovel.cMun')] })
      expect(comImovel({ cMun: '3550308', gUnidImob: [] })).toEqual({ ok: false, motivos: [expect.stringContaining('1 a 99')] })
    })
  })

  it('controle negativo: a DPS da restrita sem o indDest não valida no XSD', async () => {
    const r = naRestrita({ ibsCbs: IBS }) as any
    const sem = r.xml.replace('<indDest>0</indDest>', '')
    const v = await validarNoXsd(sem, RESTRITA, 'DPS')
    expect(v.valido).toBe(false)
    expect(v.erros.join(' ')).toContain('indDest')
  })
})
