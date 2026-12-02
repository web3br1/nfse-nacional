# XSD de produção restrita `PRODREST-v1.01-20261124`

- URL: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita/esquemas-xsd-producao-restrita-20261124.zip
- Baixado em: 2026-12-01 (página "produção restrita" do portal, atualizada em 25/11/2026)
- Zip: 39728 bytes, `sha256` `1ca83c1a7929f6d5684c9a17700fe3d3a375e4ea12b7ccb832bfc369768902c0`
- Conteúdo aqui: todos os arquivos do zip (10 `.xsd`, todos na raiz do zip), sem alteração de byte (`.gitattributes` marca `*.xsd` como `-text`).
- Substitui o `PRODREST-v1.01-20261020`: contra ele mudaram só `tiposComplexos_v1.01.xsd` e `tiposSimples_v1.01.xsd`. O `indDest` saiu do grupo `IBSCBS` e passou a ser obrigatório em `TCInfDPS`, logo depois de `toma` (linha 845 de `tiposComplexos_v1.01.xsd`).

## sha256 de cada .xsd (conferido por test/dps.test.ts)

- `7032188bb6f137d52b16512583b739a361e6b1434c42cb539a29b8efa32f8321` CNC_v1.00.xsd
- `fe45e5250a48e519aba89fc6a472863b8e602ed957778fb64692804933a00d0c` DPS_v1.01.xsd
- `af0bd2d8c50acba3d9c3f3f515426eca083b3f66e3211ce8dd48a7cf101818b8` NFSe_v1.01.xsd
- `986d0a1c4d27454f712169849aa7c2380aaa4560bd9c920e0ff03ba6599ae28b` evento_v1.01.xsd
- `e90b6816d29cca0bd5ed8f86ad98d3b7b0d8bbfc11a7583e6ff8f98170fd4009` pedRegEvento_v1.01.xsd
- `af606b7317824fa8fa7ad8e44bac2ad8530cd5d162ebcdec647205473c41d525` tiposCnc_v1.00.xsd
- `3e72f4d443dfefb6c9eb97c97719261e2c0bba7a1542193729a1799ac3abdb96` tiposComplexos_v1.01.xsd
- `1b32bea21089dc232d78b62d805e9c07382f440d4e0ea2cb3fb6b82ebde68c11` tiposEventos_v1.01.xsd
- `e20074f552b2000227adcc89492ed9485b776ea96695b693444001d70c441e0c` tiposSimples_v1.01.xsd
- `8c9792a056aedcadfc95bf16f2d7448a35da40df71533e20aea37d0329980c48` xmldsig-core-schema.xsd
