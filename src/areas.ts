// Áreas do portal. Para criar uma área nova, basta acrescentar aqui.
export interface Area {
  id: string
  nome: string
  grupo: 'Operação' | 'Administrativo'
  resumo: string
  previsto: string[]   // o que a área vai ter
  icone: string        // desenho do ícone (SVG path)
  pronta: boolean
  pais?: string[]      // áreas onde este app aparece por dentro (ex.: Gestão de Frota no Financeiro e na Diretoria)
}

export const AREAS: Area[] = [
  {
    id: 'loja',
    nome: 'Loja',
    grupo: 'Operação',
    resumo: 'Hortifruti da loja (estoque, perdas, pedidos e NF), recebimento, escalas e chamados',
    previsto: ['HORT da loja (consulta)', 'Checklist de abertura e fechamento', 'Ocorrências da loja'],
    icone: 'M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6',
    pronta: true,
  },
  {
    id: 'estoque_hort',
    nome: 'Estoque HORT',
    grupo: 'Operação',
    pais: ['loja'],
    resumo: 'Estoque e perda de cada produto e tipo, por filial',
    previsto: ['Fechamento do dia pelo líder: estoque e perda de cada tipo (Tomate Saladete, Abóbora Paulista…)', 'Produtos com figura, fácil de achar no celular', 'Motivo da perda e foto opcional', 'Visão do comprador e da diretoria por filial'],
    icone: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
    pronta: true,
  },
  {
    id: 'entrada_nf',
    nome: 'Entrada de NF',
    grupo: 'Operação',
    pais: ['loja'],
    resumo: 'Lançar NF-e pelo XML ou nota de produtor rural; só NF movimenta o estoque',
    previsto: ['XML da NF-e: filial, fornecedor, itens e preços lidos sozinhos', 'Produtor rural: lançamento manual com foto da nota', 'Atualiza estoque e custo médio'],
    icone: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
    pronta: true,
  },
  {
    id: 'correspondencia',
    nome: 'Correspondência',
    grupo: 'Operação',
    pais: ['loja'],
    resumo: 'NF-e e malote da loja para o CD, com motorista; o CD confere se bateu',
    previsto: ['NF-e pelo código de barras da DANFE', 'Malote com lacre e cheques', 'Conferência do CD com divergências'],
    icone: 'M4 4h16v16H4zM4 8l8 5 8-5',
    pronta: true,
  },
  {
    id: 'recebimento',
    nome: 'Recebimento',
    grupo: 'Operação',
    resumo: 'Conferência de NF no coletor',
    previsto: ['Leitura da chave da NF e dos produtos no coletor', 'Divergências na hora (faltou, sobrou, fora da nota)', 'Entrada automática no estoque do Hortifruti'],
    icone: 'M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14',
    pronta: false,
  },
  {
    id: 'financeiro',
    nome: 'Financeiro',
    grupo: 'Administrativo',
    resumo: 'Contas a pagar, a receber e caixa',
    previsto: ['Contas a pagar e a receber por filial', 'Fluxo de caixa e vencimentos da semana', 'Conferência de fechamento de caixa das lojas'],
    icone: 'M12 2v20M17 6.5c0-1.9-2.2-3.5-5-3.5S7 4.6 7 6.5 9.2 10 12 10s5 1.6 5 3.5-2.2 3.5-5 3.5-5-1.6-5-3.5',
    pronta: false,
  },
  {
    id: 'controladoria',
    nome: 'Controladoria',
    grupo: 'Administrativo',
    resumo: 'Controles internos, conferências e indicadores',
    previsto: ['Conferência de estoque e perdas por loja', 'Acompanhamento de NFs e custos', 'Indicadores e auditoria interna'],
    icone: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
    pronta: false,
  },
  {
    id: 'contabilidade',
    nome: 'Contabilidade',
    grupo: 'Administrativo',
    resumo: 'Notas, movimentação e fechamento contábil',
    previsto: ['Consulta das NFs lançadas', 'Movimentação de estoque e patrimônio', 'Fechamento do mês'],
    icone: 'M4 3h16v18H4zM8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h6',
    pronta: false,
  },
  {
    id: 'abastecimento',
    nome: 'Gestão de Frota',
    grupo: 'Administrativo',
    pais: ['financeiro'],
    resumo: 'Média de consumo por veículo e custo por km',
    previsto: ['Saldo dos tanques S10 e S500', 'Lançamento de abastecimento pela filial', 'Consumo por veículo (km/L) e alertas', 'Conferência do tanque pela régua'],
    icone: 'M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17M3 22h12M6 8h6M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-3-3',
    pronta: true,
  },
  {
    id: 'rh',
    nome: 'Recursos Humanos',
    grupo: 'Administrativo',
    resumo: 'Colaboradores e documentos (termo aditivo 5x2)',
    previsto: ['Vagas abertas e candidatos', 'Treinamentos e integração de novos colaboradores', 'Avaliações e feedbacks'],
    icone: 'M16 19c0-2.2-1.8-4-4-4H7c-2.2 0-4 1.8-4 4M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19c0-1.9-1.3-3.5-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8',
    pronta: true,
  },
  {
    id: 'ponto',
    nome: 'Relógio de Ponto',
    grupo: 'Administrativo',
    resumo: 'Batidas dos relógios de todas as lojas, espelho do mês e alertas de atraso, intervalo e interjornada',
    previsto: ['Ponto do dia por loja', 'Espelho do mês por colaborador', 'Alertas da escala (CLT)'],
    icone: 'M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v5l3 2M9 2h6',
    pronta: true,
  },
  {
    id: 'email',
    nome: 'São Luiz Email',
    grupo: 'Administrativo',
    resumo: 'Ler e enviar seus e-mails aqui dentro, como no Thunderbird',
    previsto: ['Caixa de entrada, pastas e busca', 'Responder, encaminhar e anexos', 'Várias contas por pessoa'],
    icone: 'M3 5h18v14H3zM3 6l9 7 9-7',
    pronta: true,
  },
  {
    id: 'dp',
    nome: 'Departamento Pessoal',
    grupo: 'Administrativo',
    resumo: 'Escala, ponto, férias e folha',
    previsto: ['Escala de folgas e postos por filial', 'Ponto e banco de horas', 'Férias, afastamentos e documentos'],
    icone: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4M8 14h3M8 17h6',
    pronta: false,
  },
  {
    id: 'escalas',
    nome: 'Escalas',
    grupo: 'Administrativo',
    resumo: 'Acesso ao sistema de escalas',
    previsto: ['Abre o sistema de escalas pelo link configurado'],
    icone: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4M8 14h2M12 14h2M16 14h0M8 17h2M12 17h2',
    pronta: true,
  },
  {
    id: 'diretoria',
    nome: 'Diretoria',
    grupo: 'Administrativo',
    resumo: 'Painel de todas as lojas: estoque, perdas, lançamentos e top 5 do HORT',
    previsto: ['Estoque e perda por loja', 'Top 5 perdas e top 5 vendas da rede', 'Lançamentos e pendências por loja'],
    icone: 'M3 3v18h18M7 15l4-4 3 3 6-6',
    pronta: true,
  },
  {
    id: 'ti',
    nome: 'Tecnologia da Informação',
    grupo: 'Administrativo',
    resumo: 'Chamados, calendário, Estoque TI e patrimônio',
    previsto: ['Abrir chamado', 'Acompanhar o andamento', 'Conversa com a equipe de TI'],
    icone: 'M3 4h18v12H3zM8 20h8M12 16v4',
    pronta: true,
  },
  {
    id: 'chamados',
    nome: 'Chamados',
    grupo: 'Administrativo',
    pais: ['ti'],
    resumo: 'Abrir e acompanhar chamados, com métricas de atendimento',
    previsto: [],
    icone: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
    pronta: true,
  },
  {
    id: 'patrimonio',
    nome: 'Patrimônio São Luiz',
    grupo: 'Administrativo',
    pais: ['ti'],
    resumo: 'Acervo por filial com plaqueta e QR, Estoque TI (reservas), histórico, despesas e chamados',
    previsto: ['Cadastro e importação por planilha', 'Etiquetas com QR Code', 'Histórico de movimentação e manutenção', 'Despesas por equipamento'],
    icone: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2v2h-2zM18 14h2v2h-2z',
    pronta: true,
  },
]

export const GRUPOS = ['Operação', 'Administrativo'] as const

// Apps que ficam dentro de uma área
export const filhosDe = (id: string) => AREAS.filter((a) => a.pais?.includes(id))
