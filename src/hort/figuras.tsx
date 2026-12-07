// Figuras do HORT: desenhos simples, feitos aqui, para o líder reconhecer o produto de longe.
// Se o produto tiver foto cadastrada, a foto vem primeiro.

type Forma =
  | 'redondo' | 'oval' | 'pera' | 'banana' | 'uva' | 'folha' | 'repolho' | 'raiz' | 'beterraba' | 'bulbo' | 'alho'
  | 'pimentao' | 'pimenta' | 'abobora' | 'comprido' | 'milho' | 'brocolis' | 'couveflor' | 'morango' | 'cereja'
  | 'abacaxi' | 'vagem' | 'gengibre' | 'melancia' | 'tigela' | 'tuberculo' | 'mandioca' | 'carambola' | 'coco' | 'maco'

interface Figura { forma: Forma; cor: string; cor2?: string; fundo: string }

const VERDE = '#3E8E41', VERDE_ESC = '#2B6B2E', FOLHA = '#4CAF50', MARROM = '#8D5B3A'

// Ordem importa: o primeiro que casar vence (mais específico antes)
const REGRAS: [RegExp, Figura][] = [
  [/SALADA DE FRUTAS/, { forma: 'tigela', cor: '#F4A62A', cor2: '#E53935', fundo: '#FFF1DC' }],
  [/SALADA VERDE/, { forma: 'tigela', cor: '#66BB6A', cor2: '#C5E1A5', fundo: '#E8F5E9' }],
  [/TOMATE (CEREJA|GRAPE)/, { forma: 'cereja', cor: '#E53935', fundo: '#FDE3E1' }],
  [/TOMATE/, { forma: 'redondo', cor: '#E53935', cor2: VERDE, fundo: '#FDE3E1' }],
  [/ALFACE ROXA/, { forma: 'folha', cor: '#8E3B5A', cor2: '#C2185B', fundo: '#F6E3EC' }],
  [/ALFACE AMERICANA/, { forma: 'repolho', cor: '#A5D66B', cor2: '#7CB342', fundo: '#EEF7E0' }],
  [/ALFACE|ALMEIRAO|CHICORIA|ESCAROLA/, { forma: 'folha', cor: '#7CC24A', cor2: '#4E9A2A', fundo: '#EAF6DF' }],
  [/RUCULA|AGRIAO|ESPINAFRE|MOSTARDA|COUVE \d|COUVE KG|COUVE 100G|ACELGA/, { forma: 'folha', cor: '#2E7D32', cor2: '#1B5E20', fundo: '#E3F1E4' }],
  [/COUVE FLOR ROXA/, { forma: 'couveflor', cor: '#8E44AD', cor2: FOLHA, fundo: '#F1E4F7' }],
  [/COUVE FLOR/, { forma: 'couveflor', cor: '#FFF8E1', cor2: FOLHA, fundo: '#D9E6CB' }],
  [/REPOLHO ROX/, { forma: 'repolho', cor: '#7B3F8C', cor2: '#5E2A6D', fundo: '#F1E4F7' }],
  [/REPOLHO/, { forma: 'repolho', cor: '#B5D99C', cor2: '#7CB342', fundo: '#EEF7E0' }],
  [/BROCOLIS/, { forma: 'brocolis', cor: '#2E7D32', cor2: '#81C784', fundo: '#E3F1E4' }],
  [/SALSINHA|SALSA\/|CEBOLINHA|COENTRO|HORTELA|MANJERICAO|ALECRIM|SALSAO/, { forma: 'maco', cor: '#43A047', cor2: '#2E7D32', fundo: '#E3F1E4' }],
  [/ALHO PORO/, { forma: 'maco', cor: '#C5E1A5', cor2: '#558B2F', fundo: '#E3EDD8' }],
  [/ALHO/, { forma: 'alho', cor: '#FFFDF7', cor2: '#A8957A', fundo: '#E4DCCB' }],
  [/CEBOLA ROXA/, { forma: 'bulbo', cor: '#8E2F5A', cor2: '#C2185B', fundo: '#F6E3EC' }],
  [/CEBOLA BRANCA/, { forma: 'bulbo', cor: '#FFFDF5', cor2: '#A8957A', fundo: '#E4DCCB' }],
  [/CEBOLA/, { forma: 'bulbo', cor: '#D9963A', cor2: '#A9692A', fundo: '#FBEBD6' }],
  [/BATATA DOCE/, { forma: 'tuberculo', cor: '#A0436B', cor2: '#7B2F52', fundo: '#F6E3EC' }],
  [/BATATA YACOM/, { forma: 'tuberculo', cor: '#B8875A', cor2: MARROM, fundo: '#F4EADF' }],
  [/BATATA ASTERIX/, { forma: 'tuberculo', cor: '#C0392B', cor2: '#922B21', fundo: '#FBE4E0' }],
  [/BATATA/, { forma: 'tuberculo', cor: '#D8B56A', cor2: '#B08D45', fundo: '#F7EEDB' }],
  [/MANDIOCA SALSA|MANDIOQUINHA/, { forma: 'raiz', cor: '#F2D27A', cor2: FOLHA, fundo: '#FBF3DA' }],
  [/MANDIOCA|AIPIM/, { forma: 'mandioca', cor: '#7A4E2D', cor2: '#F3E9D2', fundo: '#F4EADF' }],
  [/CARA |CARA$|INHAME/, { forma: 'tuberculo', cor: '#8D6E63', cor2: '#5D4037', fundo: '#EFE6E2' }],
  [/GENGIBRE/, { forma: 'gengibre', cor: '#D7B377', cor2: '#B08D57', fundo: '#F7EEDB' }],
  [/CENOURA/, { forma: 'raiz', cor: '#F57C00', cor2: FOLHA, fundo: '#FFEBD6' }],
  [/BETERRABA/, { forma: 'beterraba', cor: '#8E1B4B', cor2: FOLHA, fundo: '#F6E3EC' }],
  [/RABANETE/, { forma: 'beterraba', cor: '#E53961', cor2: FOLHA, fundo: '#FDE3E9' }],
  [/NABO/, { forma: 'raiz', cor: '#FFFDF7', cor2: FOLHA, fundo: '#E4DCCB' }],
  [/PIMENTAO AMARELO|PIMENTAO A /, { forma: 'pimentao', cor: '#FBC02D', cor2: VERDE, fundo: '#FFF6D6' }],
  [/PIMENTAO VERMELHO/, { forma: 'pimentao', cor: '#D32F2F', cor2: VERDE, fundo: '#FDE3E1' }],
  [/PIMENTAO COLORID/, { forma: 'pimentao', cor: '#F57C00', cor2: VERDE, fundo: '#FFEBD6' }],
  [/PIMENTAO/, { forma: 'pimentao', cor: '#388E3C', cor2: VERDE_ESC, fundo: '#E3F1E4' }],
  [/PIMENTA (CAMBUCI)/, { forma: 'pimentao', cor: '#C62828', cor2: VERDE, fundo: '#FDE3E1' }],
  [/PIMENTA (DOCE|AMERICANA)/, { forma: 'pimenta', cor: '#43A047', cor2: VERDE_ESC, fundo: '#E3F1E4' }],
  [/PIMENTA/, { forma: 'pimenta', cor: '#D32F2F', cor2: VERDE, fundo: '#FDE3E1' }],
  [/ABOBORA (MENINA|PESCOCO|ITALIA)/, { forma: 'comprido', cor: '#E0A030', cor2: '#6B8E23', fundo: '#FFF1DC' }],
  [/ABOBORA (CABOTIA|PAULISTA)/, { forma: 'abobora', cor: '#2F6B3A', cor2: '#F2A93B', fundo: '#E3F1E4' }],
  [/ABOBORA/, { forma: 'abobora', cor: '#EF8A1E', cor2: '#6B8E23', fundo: '#FFEBD6' }],
  [/ABOBRINHA/, { forma: 'comprido', cor: '#7CB342', cor2: '#558B2F', fundo: '#EEF7E0' }],
  [/PEPINO JAP/, { forma: 'comprido', cor: '#2E7D32', cor2: '#1B5E20', fundo: '#E3F1E4' }],
  [/PEPINO/, { forma: 'comprido', cor: '#8BC34A', cor2: '#558B2F', fundo: '#EEF7E0' }],
  [/BERINJELA/, { forma: 'comprido', cor: '#4A148C', cor2: VERDE, fundo: '#EEE3F6' }],
  [/CHUCHU/, { forma: 'pera', cor: '#9CCC65', cor2: '#7CB342', fundo: '#EEF7E0' }],
  [/JILO|MAXIXE/, { forma: 'oval', cor: '#689F38', cor2: VERDE_ESC, fundo: '#EEF7E0' }],
  [/QUIABO|VAGEM|ERVILHA/, { forma: 'vagem', cor: '#558B2F', cor2: '#33691E', fundo: '#EEF7E0' }],
  [/MILHO/, { forma: 'milho', cor: '#FBC02D', cor2: '#7CB342', fundo: '#FFF6D6' }],
  [/MORANGO/, { forma: 'morango', cor: '#E53935', cor2: FOLHA, fundo: '#FDE3E1' }],
  [/CEREJA/, { forma: 'cereja', cor: '#9B1B30', fundo: '#F6E3E6' }],
  [/AMORA|MIRTILO|JABUTICABA/, { forma: 'uva', cor: '#3A1F4B', cor2: '#5E3A7A', fundo: '#ECE4F1' }],
  [/UVA (NIAGARA|NIA |RUBI|BENIT|BRASIL|BRA |ISIS|VIT|VITORIA|VRM|RED|CRIMSON|NUBIA|V |VI |M |B |JUBI|C N|ARR|DIVERT)/, { forma: 'uva', cor: '#6A1B4D', cor2: '#8E2A66', fundo: '#F3E3EC' }],
  [/UVA/, { forma: 'uva', cor: '#9CCC65', cor2: '#7CB342', fundo: '#EEF7E0' }],
  [/BANANA (MACA|PRATA)/, { forma: 'banana', cor: '#FDD835', cor2: '#8D6E63', fundo: '#FFF8D6' }],
  [/BANANA TERRA/, { forma: 'banana', cor: '#F9A825', cor2: '#6D4C41', fundo: '#FFF1D2' }],
  [/BANANA/, { forma: 'banana', cor: '#FFE135', cor2: '#7CB342', fundo: '#FFF8D6' }],
  [/MACA (GOLDEN|VERDE)/, { forma: 'redondo', cor: '#E6D23A', cor2: '#6D4C41', fundo: '#FFF8D6' }],
  [/MACA/, { forma: 'redondo', cor: '#C62828', cor2: '#6D4C41', fundo: '#FDE3E1' }],
  [/PERA ASIATICA/, { forma: 'redondo', cor: '#D7B56D', cor2: '#6D4C41', fundo: '#F7EEDB' }],
  [/PERA RED/, { forma: 'pera', cor: '#B23A3A', cor2: '#6D4C41', fundo: '#FBE4E0' }],
  [/PERA/, { forma: 'pera', cor: '#C5D86D', cor2: '#6D4C41', fundo: '#F3F7DC' }],
  [/LIMAO SICILIANO/, { forma: 'oval', cor: '#FDD835', cor2: VERDE, fundo: '#FFF8D6' }],
  [/LIMAO ROSA|LARANJA|TANGERINA|MEXERICA|PONKAN/, { forma: 'redondo', cor: '#F57C00', cor2: VERDE, fundo: '#FFEBD6' }],
  [/LIMAO/, { forma: 'redondo', cor: '#7CB342', cor2: VERDE_ESC, fundo: '#EEF7E0' }],
  [/MELANCIA AMARELA/, { forma: 'melancia', cor: '#FDD835', cor2: '#2E7D32', fundo: '#FFF8D6' }],
  [/MELANCIA/, { forma: 'melancia', cor: '#E53961', cor2: '#2E7D32', fundo: '#FDE3E9' }],
  [/MELAO (SAPO|ORANGE|CANTALUPE|GALIA|REI|DINO)/, { forma: 'redondo', cor: '#C8B06A', cor2: '#8D7B3A', fundo: '#F7F0DB' }],
  [/MELAO/, { forma: 'oval', cor: '#F2C94C', cor2: '#B08D45', fundo: '#FFF6D6' }],
  [/MAMAO/, { forma: 'oval', cor: '#F39C3D', cor2: '#7CB342', fundo: '#FFEBD6' }],
  [/MANGA/, { forma: 'oval', cor: '#F4A62A', cor2: '#C0392B', fundo: '#FFF1DC' }],
  [/ABACATE/, { forma: 'pera', cor: '#4E7D2F', cor2: '#33531F', fundo: '#E8F0DF' }],
  [/ABACAXI/, { forma: 'abacaxi', cor: '#E0A030', cor2: '#558B2F', fundo: '#FFF1DC' }],
  [/COCO/, { forma: 'coco', cor: '#6FA33A', cor2: '#F7F3E8', fundo: '#EEF7E0' }],
  [/KIWI/, { forma: 'oval', cor: '#8D6E4A', cor2: '#7CB342', fundo: '#F4EADF' }],
  [/GOIABA/, { forma: 'redondo', cor: '#9CCC65', cor2: VERDE_ESC, fundo: '#EEF7E0' }],
  [/MARACUJA DOCE/, { forma: 'oval', cor: '#F2C94C', cor2: VERDE, fundo: '#FFF6D6' }],
  [/MARACUJA/, { forma: 'redondo', cor: '#E6C229', cor2: VERDE, fundo: '#FFF6D6' }],
  [/CAQUI/, { forma: 'redondo', cor: '#F26B1D', cor2: VERDE_ESC, fundo: '#FFEBD6' }],
  [/PESSEGO|NECTARINA/, { forma: 'redondo', cor: '#F28C5A', cor2: '#6D4C41', fundo: '#FFE9DC' }],
  [/AMEIXA/, { forma: 'redondo', cor: '#5E2750', cor2: '#6D4C41', fundo: '#F1E4EE' }],
  [/ROMA/, { forma: 'redondo', cor: '#B71C1C', cor2: '#7B1414', fundo: '#FBE0E0' }],
  [/FIGO/, { forma: 'pera', cor: '#6A3B5E', cor2: '#4E2A45', fundo: '#F1E4EE' }],
  [/PITAIA/, { forma: 'oval', cor: '#E91E7A', cor2: '#7CB342', fundo: '#FDE3F0' }],
  [/LICHIA/, { forma: 'cereja', cor: '#D84343', fundo: '#FDE3E1' }],
  [/CARAMBOLA/, { forma: 'carambola', cor: '#F2C94C', cor2: '#D4A72C', fundo: '#FFF6D6' }],
  [/ATEMOIA|GRAVIOLA/, { forma: 'redondo', cor: '#8BC34A', cor2: '#558B2F', fundo: '#EEF7E0' }],
  [/CAJU/, { forma: 'pera', cor: '#E8452C', cor2: '#8D5B3A', fundo: '#FDE6E0' }],
  [/ALCACHOFRA/, { forma: 'repolho', cor: '#6B8E5A', cor2: '#4E6B40', fundo: '#E8F0DF' }],
]

const PADRAO: Figura = { forma: 'folha', cor: '#9CCC65', cor2: '#7CB342', fundo: '#EEF7E0' }

export function figuraDe(nome: string): Figura {
  const n = nome.toUpperCase()
  return REGRAS.find(([r]) => r.test(n))?.[1] ?? PADRAO
}

function Desenho({ f }: { f: Figura }) {
  const c = f.cor, c2 = f.cor2 ?? VERDE
  switch (f.forma) {
    case 'redondo': return <>
      <circle cx="32" cy="36" r="20" fill={c} />
      <ellipse cx="25" cy="29" rx="5" ry="3.5" fill="#fff" opacity=".35" />
      <path d="M32 16 v-6" stroke="#6D4C41" strokeWidth="3" strokeLinecap="round" />
      <path d="M33 13 c6 -6 13 -4 14 -2 c-4 4 -10 5 -14 2z" fill={c2} />
    </>
    case 'oval': return <>
      <ellipse cx="32" cy="34" rx="15" ry="21" fill={c} transform="rotate(-20 32 34)" />
      <ellipse cx="26" cy="26" rx="4" ry="6" fill="#fff" opacity=".3" transform="rotate(-20 26 26)" />
      <path d="M38 14 c3 -4 7 -5 9 -4" stroke={c2} strokeWidth="3" strokeLinecap="round" fill="none" />
    </>
    case 'pera': return <>
      <path d="M32 12 c-6 0 -7 8 -8 13 c-1 5 -9 9 -9 19 c0 9 8 14 17 14 s17 -5 17 -14 c0 -10 -8 -14 -9 -19 c-1 -5 -2 -13 -8 -13z" fill={c} />
      <ellipse cx="25" cy="40" rx="4" ry="6" fill="#fff" opacity=".25" />
      <path d="M32 12 v-5" stroke="#6D4C41" strokeWidth="3" strokeLinecap="round" />
      <path d="M33 9 c5 -4 10 -3 11 -1 c-3 3 -8 4 -11 1z" fill={c2} />
    </>
    case 'banana': return <>
      <path d="M12 22 c4 22 22 32 40 26 c2 -1 2 -4 0 -4 c-16 3 -30 -6 -34 -24z" fill={c} />
      <path d="M16 18 c6 20 22 28 38 22 c2 -1 1 -4 -1 -3 c-14 4 -27 -4 -32 -21z" fill={c} opacity=".85" stroke="#C9A800" strokeWidth=".8" />
      <path d="M14 14 l4 6" stroke={c2} strokeWidth="4" strokeLinecap="round" />
    </>
    case 'uva': return <>
      {[[24, 22], [34, 22], [44, 22], [29, 31], [39, 31], [24, 40], [34, 40], [29, 49], [39, 40], [34, 56]].map(([x, y], i) =>
        <circle key={i} cx={x} cy={y - 4} r="6.2" fill={i % 2 ? c2 : c} />)}
      <path d="M34 12 v-6" stroke="#6D4C41" strokeWidth="3" strokeLinecap="round" />
      <path d="M35 9 c6 -5 13 -3 14 -1 c-4 4 -10 4 -14 1z" fill={FOLHA} />
    </>
    case 'folha': return <>
      <path d="M32 56 c-14 0 -22 -10 -22 -20 c0 -6 4 -9 8 -9 c-2 -8 4 -14 10 -12 c2 -6 10 -6 12 0 c6 -2 12 4 10 12 c4 0 8 3 8 9 c0 10 -8 20 -22 20z" fill={c} />
      <path d="M32 56 c-8 -6 -12 -16 -10 -26 M32 56 c0 -10 0 -22 0 -32 M32 56 c8 -6 12 -16 10 -26" stroke={c2} strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
    case 'repolho': return <>
      <circle cx="32" cy="35" r="21" fill={c2} />
      <circle cx="32" cy="35" r="15" fill={c} />
      <path d="M32 20 c-8 6 -8 24 0 30 M32 20 c8 6 8 24 0 30" stroke={c2} strokeWidth="2" fill="none" />
    </>
    case 'maco': return <>
      <path d="M26 58 l4 -22 M32 58 v-24 M38 58 l-4 -22" stroke={c2} strokeWidth="3" strokeLinecap="round" />
      <circle cx="22" cy="24" r="9" fill={c} /><circle cx="32" cy="16" r="10" fill={c} /><circle cx="42" cy="24" r="9" fill={c} />
      <circle cx="30" cy="28" r="7" fill={c2} opacity=".6" />
      <rect x="27" y="44" width="10" height="5" rx="2" fill="#C0392B" />
    </>
    case 'raiz': return <>
      <path d="M24 22 h16 c0 14 -4 26 -8 36 c-4 -10 -8 -22 -8 -36z" fill={c} stroke="#000" strokeOpacity=".12" strokeWidth="1.2" />
      <path d="M26 30 h5 M29 38 h5 M28 46 h4" stroke="#000" strokeOpacity=".15" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M28 22 c-6 -6 -8 -12 -6 -16 M32 22 v-16 M36 22 c6 -6 8 -12 6 -16" stroke={c2} strokeWidth="4" strokeLinecap="round" fill="none" />
    </>
    case 'beterraba': return <>
      <circle cx="32" cy="40" r="15" fill={c} />
      <path d="M32 55 v6" stroke={c} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M28 26 c-6 -6 -8 -12 -6 -18 M32 26 v-18 M36 26 c6 -6 8 -12 6 -18" stroke={c2} strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="26" cy="35" rx="4" ry="3" fill="#fff" opacity=".25" />
    </>
    case 'bulbo': return <>
      <path d="M32 14 c-4 8 -20 14 -20 28 c0 9 9 16 20 16 s20 -7 20 -16 c0 -14 -16 -20 -20 -28z" fill={c} stroke={c2} strokeWidth="1.2" />
      <path d="M32 18 c-3 10 -10 20 -8 38 M32 18 c3 10 10 20 8 38" stroke={c2} strokeWidth="1.6" fill="none" />
      <path d="M32 14 v-6" stroke={c2} strokeWidth="3" strokeLinecap="round" />
    </>
    case 'alho': return <>
      <path d="M32 12 c-4 8 -18 14 -18 28 c0 10 8 16 18 16 s18 -6 18 -16 c0 -14 -14 -20 -18 -28z" fill={c} stroke={c2} strokeWidth="1.5" />
      <path d="M32 16 c-6 10 -8 24 -6 38 M32 16 c6 10 8 24 6 38 M32 16 v40" stroke={c2} strokeWidth="1.4" fill="none" />
    </>
    case 'pimentao': return <>
      <path d="M16 26 c0 -6 6 -8 10 -6 c3 -3 9 -3 12 0 c4 -2 10 0 10 6 c0 12 -4 30 -16 30 s-16 -18 -16 -30z" fill={c} />
      <path d="M32 21 c0 10 0 22 0 34" stroke="#000" strokeOpacity=".12" strokeWidth="2" />
      <path d="M32 21 v-8 c0 -3 3 -5 6 -5" stroke={c2} strokeWidth="4" strokeLinecap="round" fill="none" />
    </>
    case 'pimenta': return <>
      <path d="M22 18 c10 2 22 14 24 36 c0 3 -3 3 -4 1 c-6 -14 -14 -22 -22 -28 c-3 -3 -2 -9 2 -9z" fill={c} />
      <path d="M22 18 c-2 -4 -6 -6 -10 -5" stroke={c2} strokeWidth="4" strokeLinecap="round" fill="none" />
    </>
    case 'abobora': return <>
      <ellipse cx="32" cy="38" rx="24" ry="18" fill={c} />
      <path d="M32 20 c-8 6 -8 30 0 36 M32 20 c8 6 8 30 0 36 M18 24 c-6 8 -6 22 2 30 M46 24 c6 8 6 22 -2 30" stroke="#000" strokeOpacity=".15" strokeWidth="2" fill="none" />
      <path d="M32 21 c0 -6 2 -10 6 -12" stroke={c2} strokeWidth="5" strokeLinecap="round" fill="none" />
    </>
    case 'comprido': return <>
      <path d="M14 48 c-4 -4 -2 -10 4 -14 l22 -20 c6 -5 14 -2 12 6 c-1 4 -3 6 -6 9 l-20 19 c-4 3 -9 4 -12 0z" fill={c} />
      <path d="M22 40 l18 -17" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
      <path d="M48 14 l5 -5" stroke={c2} strokeWidth="5" strokeLinecap="round" />
    </>
    case 'milho': return <>
      <path d="M32 8 c8 0 11 14 11 26 s-4 22 -11 22 s-11 -10 -11 -22 s3 -26 11 -26z" fill={c} />
      {[14, 20, 26, 32, 38, 44, 50].map((y) => <path key={y} d={`M23 ${y} h18`} stroke="#000" strokeOpacity=".1" strokeWidth="1.5" />)}
      <path d="M28 60 c-10 -6 -14 -20 -12 -34 c6 8 10 20 12 34z M36 60 c10 -6 14 -20 12 -34 c-6 8 -10 20 -12 34z" fill={c2} />
    </>
    case 'brocolis': return <>
      <path d="M28 58 l2 -22 h4 l2 22z" fill={c2} />
      <circle cx="22" cy="28" r="10" fill={c} /><circle cx="32" cy="20" r="11" fill={c} /><circle cx="42" cy="28" r="10" fill={c} /><circle cx="32" cy="32" r="9" fill={c} />
    </>
    case 'couveflor': return <>
      <path d="M10 40 c4 -14 12 -12 14 -6 M54 40 c-4 -14 -12 -12 -14 -6 M14 50 c10 6 26 6 36 0" stroke={c2} strokeWidth="6" fill="none" strokeLinecap="round" />
      <g stroke="#CDBF9A" strokeWidth="1.5"><circle cx="24" cy="32" r="9" fill={c} /><circle cx="32" cy="26" r="10" fill={c} /><circle cx="40" cy="32" r="9" fill={c} /><circle cx="32" cy="38" r="10" fill={c} /></g>
    </>
    case 'morango': return <>
      <path d="M32 58 c-12 -6 -20 -20 -18 -32 c2 -6 10 -6 18 -4 c8 -2 16 -2 18 4 c2 12 -6 26 -18 32z" fill={c} />
      {[[24, 32], [32, 30], [40, 32], [27, 40], [37, 40], [32, 48]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="1.2" ry="1.8" fill="#FFE082" />)}
      <path d="M20 22 l6 -10 l6 8 l6 -8 l6 10 c-8 4 -16 4 -24 0z" fill={c2} />
    </>
    case 'cereja': return <>
      <path d="M22 40 c2 -14 8 -24 18 -30 M42 42 c0 -14 -2 -24 -2 -32" stroke="#5D4037" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <circle cx="22" cy="44" r="11" fill={c} /><circle cx="42" cy="46" r="11" fill={c} />
      <circle cx="18" cy="40" r="3" fill="#fff" opacity=".35" /><circle cx="38" cy="42" r="3" fill="#fff" opacity=".35" />
      <path d="M40 10 c6 -4 12 -2 14 0 c-4 4 -10 4 -14 0z" fill={FOLHA} />
    </>
    case 'abacaxi': return <>
      <ellipse cx="32" cy="42" rx="14" ry="17" fill={c} />
      <path d="M20 34 l24 16 M20 46 l24 -16 M22 54 l20 -26 M42 54 l-20 -26" stroke="#000" strokeOpacity=".15" strokeWidth="1.5" />
      <path d="M32 26 l-10 -16 l8 6 l2 -12 l2 12 l8 -6z" fill={c2} />
    </>
    case 'vagem': return <>
      <path d="M12 46 c10 -2 26 -14 38 -34 c2 -2 4 0 3 2 c-8 22 -24 36 -40 36 c-2 0 -3 -4 -1 -4z" fill={c} />
      <path d="M18 54 c12 -2 26 -12 36 -30 c2 -2 4 0 3 2 c-6 18 -22 32 -38 32 c-2 0 -3 -4 -1 -4z" fill={c2} />
    </>
    case 'gengibre': return <>
      <path d="M12 40 c0 -6 6 -8 10 -6 c0 -8 8 -12 12 -6 c4 -6 14 -4 14 4 c6 0 8 8 2 12 c-4 4 -12 4 -16 2 c-6 4 -14 4 -18 0 c-3 -1 -4 -4 -4 -6z" fill={c} />
      <path d="M22 36 c2 2 2 6 0 8 M34 32 c2 3 2 7 0 10 M44 36 c2 2 2 5 0 7" stroke={c2} strokeWidth="1.5" fill="none" />
    </>
    case 'melancia': return <>
      <path d="M8 26 h48 c0 16 -11 28 -24 28 s-24 -12 -24 -28z" fill={c2} />
      <path d="M12 26 h40 c0 13 -9 24 -20 24 s-20 -11 -20 -24z" fill={c} />
      {[[22, 34], [32, 38], [42, 34], [27, 42], [37, 42]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="1.4" ry="2.2" fill="#3E2723" />)}
    </>
    case 'tigela': return <>
      <circle cx="22" cy="28" r="7" fill={c} /><circle cx="33" cy="24" r="7" fill={c2} /><circle cx="43" cy="29" r="6" fill="#7CB342" />
      <path d="M8 32 h48 c0 14 -10 22 -24 22 s-24 -8 -24 -22z" fill="#90A4AE" />
      <path d="M8 32 h48" stroke="#607D8B" strokeWidth="3" strokeLinecap="round" />
    </>
    case 'tuberculo': return <>
      <path d="M12 38 c0 -12 10 -20 22 -20 c10 0 18 6 18 16 c0 12 -10 20 -22 20 c-10 0 -18 -6 -18 -16z" fill={c} />
      {[[24, 32], [38, 30], [30, 44], [42, 42]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill={c2} />)}
    </>
    case 'mandioca': return <>
      <path d="M8 44 c10 -10 30 -24 44 -30 c4 -2 6 2 4 5 c-10 12 -30 26 -44 30 c-4 1 -6 -3 -4 -5z" fill={c} />
      <path d="M50 16 c3 -1 5 1 4 3 c-2 2 -4 2 -4 -3z" fill={c2} />
    </>
    case 'carambola': return <>
      <path d="M32 8 l6 16 l17 1 l-13 11 l5 17 l-15 -10 l-15 10 l5 -17 l-13 -11 l17 -1z" fill={c} stroke={c2} strokeWidth="2" strokeLinejoin="round" />
    </>
    case 'coco': return <>
      <circle cx="32" cy="36" r="20" fill={c} />
      <path d="M32 36 m-11 0 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0" fill={c2} />
      <path d="M32 16 c-4 -4 -2 -8 0 -10" stroke="#558B2F" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  }
}

// Foto do produto (se houver) ou figura desenhada
export function FiguraProduto({ nome, foto, tamanho = 56 }: { nome: string; foto?: string | null; tamanho?: number }) {
  const f = figuraDe(nome)
  const raio = Math.round(tamanho * 0.28)
  if (foto) {
    return <img src={foto} alt="" width={tamanho} height={tamanho} loading="lazy"
      style={{ width: tamanho, height: tamanho, objectFit: 'cover', borderRadius: raio, flexShrink: 0, background: f.fundo }} />
  }
  return (
    <span aria-hidden="true" style={{ width: tamanho, height: tamanho, borderRadius: raio, background: f.fundo, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <svg viewBox="0 0 64 64" width={tamanho * 0.82} height={tamanho * 0.82}><Desenho f={f} /></svg>
    </span>
  )
}
