// Conteúdo do Manual interativo (botão ❓ Ajuda, ao lado de Sair).
// Cada tópico aparece só para quem tem acesso ao módulo (campo "area") ou é master (soMaster).

export interface Passo { titulo: string; texto: string }
export interface Topico {
  id: string
  titulo: string
  icone: string
  grupo: 'Começando' | 'Operação' | 'TI' | 'Administrativo' | 'Configurações'
  area?: string          // id do módulo (permissão); sem area = todos veem
  soMaster?: boolean
  rota?: string          // botão "Abrir esta tela"
  resumo: string
  passos: Passo[]
  dicas?: string[]
  faq?: { p: string; r: string }[]
}

export const MANUAL: Topico[] = [
  // ---------------- Começando ----------------
  {
    id: 'inicio', titulo: 'Primeiros passos', icone: '👋', grupo: 'Começando', rota: '/',
    resumo: 'Como entrar, achar os módulos e se virar no portal.',
    passos: [
      { titulo: 'Entrar', texto: 'Na tela de login, digite seu CPF e sua senha. Primeiro acesso? Clique em "Faça seu cadastro" e aguarde a aprovação do master.' },
      { titulo: 'Menu da esquerda', texto: 'Mostra só os módulos que você tem acesso, separados em Operação e Administrativo. Os marcados "em breve" ainda estão sendo construídos.' },
      { titulo: 'Tela de Início', texto: 'Atalhos para os seus módulos e o mapa "Nossas lojas".' },
      { titulo: 'Janelas', texto: 'Formulários e detalhes (abrir chamado, editar equipamento…) abrem numa janela por cima da tela. Feche no ✕, na tecla Esc ou em Cancelar. Clicar fora não fecha, para você não perder o que digitou.' },
      { titulo: 'Sino 🔔', texto: 'No topo do menu. Mostra avisos novos (chamado aberto para você, aprovação, etc.). Clique no aviso para ir direto ao assunto.' },
      { titulo: 'Sair', texto: 'Botão "Sair" no rodapé do menu. Se você ficar 60 minutos sem mexer, o portal sai sozinho (com aviso 1 minuto antes e o botão "Continuar conectado").' },
    ],
    dicas: [
      'Depois de qualquer mudança no sistema, se algo parecer antigo, aperte Ctrl + F5 para recarregar.',
      'Ao entrar, gerente de loja, equipe de TI e master veem uma janela com os chamados em aberto que importam para eles.',
    ],
    faq: [
      { p: 'Esqueci a senha. E agora?', r: 'Peça ao master: em Configurações → Usuários ele envia um novo link para você criar a senha (dá para mandar pelo WhatsApp).' },
      { p: 'Por que não vejo um módulo que meu colega vê?', r: 'Cada pessoa tem acessos próprios (ver, lançar ou gerenciar). Peça ao master para liberar.' },
    ],
  },
  {
    id: 'desfazer', titulo: 'Desfazer', icone: '↩', grupo: 'Começando',
    resumo: 'Errou? Volte o que foi salvo, passo a passo.',
    passos: [
      { titulo: 'Logo depois de salvar', texto: 'Aparece no canto da tela "✅ Salvo · ↩ Desfazer" por uns 15 segundos. Clicou, volta como estava.' },
      { titulo: 'Depois', texto: 'No menu, clique em "↩ Desfazer" (acima de Configurações). A lista mostra o que você fez, o mais novo em cima, com "campo: antes → depois".' },
      { titulo: 'Voltar passo a passo', texto: 'Desfaça de cima para baixo. Se o mesmo cadastro foi alterado de novo depois, o sistema pede para desfazer primeiro a alteração mais nova.' },
    ],
    dicas: [
      'Cada pessoa desfaz só o que ela mesma fez (até 7 dias). O master desfaz o de qualquer um (até 30 dias).',
      'Não vale para entrada/saída de estoque, balanço e chamado finalizado — esses têm lançamento de correção próprio.',
    ],
  },
  {
    id: 'mapa', titulo: 'Mapa "Nossas lojas"', icone: '🗺️', grupo: 'Começando', rota: '/',
    resumo: 'Onde fica cada loja, com a logo da bandeira e números rápidos.',
    passos: [
      { titulo: 'Abrir uma cidade', texto: 'No Início, clique na logo da cidade (no mapa ou na lista ao lado). O mapa aproxima e mostra cada loja no lugar exato.' },
      { titulo: 'Cartão da loja', texto: 'Endereço, chamados abertos, equipamentos e colaboradores (só o que você tem acesso), atalhos e "🧭 Como chegar" (abre a rota no Google Maps).' },
      { titulo: 'Pino vermelho', texto: 'A loja tem chamado urgente ou parado há mais de 48 horas.' },
    ],
    dicas: ['A roda do mouse só dá zoom depois de clicar no mapa (para não atrapalhar a rolagem).', 'Master: "📍 Ajustar local" para corrigir onde fica o pino da loja.'],
  },

  // ---------------- TI ----------------
  {
    id: 'chamados', titulo: 'Chamados de TI', icone: '🛠️', grupo: 'TI', area: 'chamados', rota: '/area/chamados',
    resumo: 'Pedir ajuda para a TI e acompanhar até resolver.',
    passos: [
      { titulo: 'Abrir chamado', texto: 'Clique em "+ Abrir chamado", escolha loja, setor, categoria e prioridade, descreva o problema e, se souber, o equipamento. Pode anexar foto.' },
      { titulo: 'Acompanhar', texto: 'Use as abas Em aberto / Aguardando aprovação / Encerrados / Todos. Clique no chamado para abrir os detalhes e conversar pelas mensagens.' },
      { titulo: 'Aprovação', texto: 'Alguns chamados precisam ser aprovados antes da TI executar (aparecem em "Aguardando aprovação").' },
      { titulo: 'Equipe de TI: finalizar', texto: 'Ao finalizar, descreva o que foi feito, informe o valor e o "Tipo do gasto": Serviço, Peça (contam como manutenção) ou Suprimento (toner, cartucho…). Pode anexar a NF.' },
      { titulo: 'Métricas', texto: 'No topo: em aberto, parados há +48 h, tempo médio de solução, gasto da TI por loja (mensal/anual) e gráficos por categoria, loja, técnico e prioridade.' },
    ],
    dicas: [
      'Cada gráfico tem botões 📊 barras / 🥧 pizza / 📈 linha — sua escolha fica gravada.',
      'Em "Gasto da TI por loja", use "Ver detalhes" para saber de onde veio cada valor.',
      'Quando sai produto do Estoque TI no chamado (ex.: toner), o custo entra sozinho.',
    ],
  },
  {
    id: 'patrimonio', titulo: 'Patrimônio — acervo e fichas', icone: '🏷️', grupo: 'TI', area: 'patrimonio', rota: '/area/patrimonio',
    resumo: 'Todos os equipamentos de cada loja: onde estão, com quem, quanto custam.',
    passos: [
      { titulo: 'Abrir uma loja', texto: 'Em "Acervo por filial", clique no cartão da loja: abre a tela só dela, com "← Todas as filiais" e um seletor para trocar de loja.' },
      { titulo: 'Lista', texto: 'Em tabela por setor (☰) ou cartões (▦). Ordem: Nome (PDV 22, 23, 24…), Plaqueta ou Minha ordem (arraste pela alça ⋮⋮ — vale para todos).' },
      { titulo: 'Adicionar', texto: '"+ Adicionar equipamento": à mão (plaqueta, tipo, marca, modelo, série, IP, loja, setor, compra, garantia, foto) ou pelo XML da NF.' },
      { titulo: 'Ficha', texto: 'Clique no equipamento. Botões: Abrir chamado, Editar (corrige também loja e setor), Mover / situação (troca de lugar, conserto com terceiro, baixa), + Despesa, fotos e QR Code.' },
      { titulo: 'Gastos', texto: '"Gasto com manutenção" (peças e serviços) e "Gasto com suprimentos" (toner, cartucho…) ficam separados. Se passar de 50% do valor de compra, o sistema sugere avaliar a troca.' },
    ],
    dicas: [
      '"O que tem nele" é para peças internas (memória, HD, fonte). Impressora, leitor e balança são periféricos — veja o tópico Periféricos.',
      'Equipamento quebrado ou descartado: use "Mover / situação → Baixado" ou o Lixo eletrônico. "Excluir" (só master) é para cadastro errado.',
    ],
  },
  {
    id: 'perifericos', titulo: 'Periféricos (impressora, leitor, balança → PDV)', icone: '🔌', grupo: 'TI', area: 'patrimonio', rota: '/area/patrimonio',
    resumo: 'Ligar equipamentos a um PDV ou computador sem perder a ficha de cada um.',
    passos: [
      { titulo: 'Ligar', texto: 'No cadastro/edição do periférico, use "Ligado a" — ou, na ficha do PDV, "+ Ligar periférico". A lista mostra plaqueta, modelo, loja, setor e responsável para não errar.' },
      { titulo: 'Ver o conjunto', texto: 'Na lista, o periférico aparece logo abaixo do principal, com ↳ e fundo verde.' },
      { titulo: 'Conserto', texto: 'Mande o periférico para conserto pela ficha dele: a despesa fica na ficha dele. Na ficha do PDV aparece "em conserto".' },
      { titulo: 'Trocar por reserva', texto: 'Na ficha do PDV, "⇄ Trocar por reserva": a reserva entra no lugar e a original fica marcada "estava em…", com o botão "↩ Voltar" para depois.' },
    ],
    dicas: ['A ficha do PDV mostra o gasto dele, dos periféricos e do conjunto.', 'Ao mover o PDV de loja/setor, o sistema pergunta se leva os periféricos junto.'],
  },
  {
    id: 'estoque_ti', titulo: 'Estoque TI (peças e consumíveis)', icone: '📦', grupo: 'TI', area: 'patrimonio', rota: '/area/patrimonio',
    resumo: 'Toner, cabos, peças: quanto tem, quanto custa e o que comprar.',
    passos: [
      { titulo: 'Cadastrar produto', texto: 'Patrimônio → Estoque TI → "+ Cadastrar produto": nome, grupo, marca, modelo, código de barras, estoque mínimo e valor unitário.' },
      { titulo: 'Entrada / saída', texto: 'No produto, "± Entrada / saída". Saída para um chamado já lança o custo no equipamento.' },
      { titulo: 'Importar XML da NF', texto: 'Lê a nota e dá entrada nos produtos com valor.' },
      { titulo: 'Balanço', texto: '"Fazer balanço": conte cada item (pode bipar o código de barras) e o sistema ajusta as diferenças.' },
      { titulo: 'Lista de compras', texto: '"🛒 Lista de compras" mostra e imprime tudo que está no mínimo, com quanto comprar e o total estimado.' },
    ],
    dicas: ['Produto sem valor unitário entra como R$ 0 nos gastos — cadastre o valor para os relatórios ficarem certos.'],
  },
  {
    id: 'pat_outros', titulo: 'Patrimônio — outras abas', icone: '🗂️', grupo: 'TI', area: 'patrimonio', rota: '/area/patrimonio',
    resumo: 'Lixo eletrônico, relatórios, planilha, etiquetas, setores e técnicos.',
    passos: [
      { titulo: '♻️ Lixo eletrônico', texto: 'Registre o descarte de equipamentos e peças (para onde foi, quando, comprovante).' },
      { titulo: 'Relatórios', texto: 'Resumos do acervo, gastos e situação dos equipamentos.' },
      { titulo: 'Importar planilha', texto: 'Carregue vários equipamentos de uma vez por planilha.' },
      { titulo: 'Etiquetas QR', texto: 'Imprima etiquetas com QR Code; quem escaneia vê a ficha pública do equipamento.' },
      { titulo: 'Setores e pessoas / Técnicos e terceiros', texto: 'Cadastre os setores, os responsáveis e as empresas de conserto (usadas em "Mover → Em manutenção").' },
      { titulo: '🗑️ Excluídos', texto: 'Registro dos equipamentos excluídos pelo master, com motivo, data e quem excluiu.' },
    ],
  },
  {
    id: 'painel_ti', titulo: 'Painel da TI (agenda)', icone: '📅', grupo: 'TI', area: 'ti', rota: '/area/ti',
    resumo: 'Agenda de preventivas e tarefas da TI e os equipamentos que mais dão trabalho.',
    passos: [
      { titulo: 'Agenda do mês', texto: 'Clique num dia para ver e criar eventos (ex.: limpeza de impressora, troca de backup). Marque como feito quando terminar.' },
      { titulo: 'Equipamentos que mais dão trabalho', texto: 'Ranking por chamados e gastos — ajuda a decidir o que trocar.' },
    ],
  },

  // ---------------- Operação ----------------
  {
    id: 'loja', titulo: 'Loja', icone: '🏪', grupo: 'Operação', area: 'loja', rota: '/area/loja',
    resumo: 'Tudo que a loja usa no dia a dia, num lugar só.',
    passos: [
      { titulo: 'Atalhos', texto: 'Hortifruti (HORT), Correspondência, Escalas e Chamados da sua loja.' },
    ],
  },
  {
    id: 'hort', titulo: 'Estoque HORT (hortifruti)', icone: '🥬', grupo: 'Operação', area: 'estoque_hort', rota: '/area/estoque_hort',
    resumo: 'Estoque, perdas e pedidos de hortifruti por loja.',
    passos: [
      { titulo: 'Lançar', texto: 'O líder lança o estoque e as perdas de cada produto (com motivo e foto opcional).' },
      { titulo: 'Lançamentos', texto: 'Confira e valide o que foi lançado.' },
      { titulo: 'Painel', texto: 'Visão por loja: estoque, perdas e pedidos.' },
      { titulo: 'Produtos', texto: 'Cadastro dos produtos com foto (quem gerencia).' },
    ],
  },
  {
    id: 'entrada_nf', titulo: 'Entrada de NF', icone: '📄', grupo: 'Operação', area: 'entrada_nf', rota: '/area/entrada_nf',
    resumo: 'Dar entrada nas notas de compra.',
    passos: [
      { titulo: 'Lançar XML', texto: 'Envie o XML da nota; o sistema lê os itens e você liga cada um ao produto certo.' },
      { titulo: 'Produtor rural', texto: 'Para nota de produtor rural (sem XML), lance os itens à mão.' },
      { titulo: 'Notas lançadas', texto: 'Consulte o que já foi lançado.' },
    ],
  },
  {
    id: 'correspondencia', titulo: 'Correspondência', icone: '✉️', grupo: 'Operação', area: 'correspondencia', rota: '/area/correspondencia',
    resumo: 'Envios das lojas para o CD: NF-e, malotes e cheques, com motorista.',
    passos: [
      { titulo: 'Novo envio', texto: 'A loja cria o envio para o CD, adiciona NF-e, malotes (com cheques) e escolhe o motorista que vai levar.' },
      { titulo: 'Conferência do CD', texto: 'O CD confere o que chegou e marca as divergências.' },
    ],
  },

  // ---------------- Administrativo ----------------
  {
    id: 'frota', titulo: 'Gestão de Frota', icone: '🚚', grupo: 'Administrativo', area: 'abastecimento', rota: '/area/abastecimento',
    resumo: 'Veículos, motoristas, abastecimentos e custo por km.',
    passos: [
      { titulo: 'Painel', texto: 'Resumo do mês e custo por km de cada veículo.' },
      { titulo: 'Veículos e Motoristas', texto: 'Cadastre e edite os veículos e os motoristas.' },
    ],
  },
  {
    id: 'rh', titulo: 'Recursos Humanos', icone: '👥', grupo: 'Administrativo', area: 'rh', rota: '/area/rh',
    resumo: 'Cadastro dos colaboradores e termo aditivo.',
    passos: [
      { titulo: 'Colaboradores', texto: 'Busque, cadastre ("+ Colaborador"), edite e imprima. "📥 Importar planilha" atualiza vários de uma vez (relação cadastral, escalas…).' },
      { titulo: 'Setor e lotação', texto: '"📥 Importar" → "🏷️ Setor e lotação": envie o PDF "Relação funcionários por setor" da folha (um por loja). O setor e a loja de cada um vêm dele (a loja pelo CNPJ do relatório) e valem mais que a escala; é esse setor que sai no termo aditivo.' },
      { titulo: 'Termo aditivo 5x2', texto: 'Gera o termo de cada colaborador já preenchido. Sem turno cadastrado, o termo usa a hora de entrada: antes das 10h = 1º turno, a partir das 10h = 2º turno.' },
    ],
  },
  {
    id: 'ponto', titulo: 'Relógio de Ponto', icone: '⏱️', grupo: 'Administrativo', area: 'ponto', rota: '/area/ponto',
    resumo: 'Batidas dos relógios Topdata, atrasos, intervalos e interjornada.',
    passos: [
      { titulo: 'Ponto do dia', texto: 'Escolha loja e data: quem chegou, atrasos, saídas antes da hora, intervalo curto/longo e interjornada menor que 11 h.' },
      { titulo: 'Espelho do mês', texto: 'Todas as batidas de uma pessoa no mês, com os alertas.' },
      { titulo: 'Pessoas do relógio', texto: 'Ligue cada pessoa do relógio ao colaborador do RH. "📄 Ligar pelo relatório de PIS da folha" faz isso em lote.' },
      { titulo: 'Relógios e Importar', texto: 'Veja os relógios de cada loja e importe arquivos AFD manualmente, se precisar.' },
    ],
  },
  {
    id: 'email', titulo: 'São Luiz Email', icone: '📧', grupo: 'Administrativo', area: 'email', rota: '/area/email',
    resumo: 'Ler e enviar e-mails das contas da empresa pelo portal.',
    passos: [
      { titulo: 'Ler', texto: 'Escolha a conta, abra a mensagem; responda, responda a todos, encaminhe ou exclua.' },
      { titulo: 'Escrever', texto: 'Clique em "✉️ Escrever", preencha para quem, assunto e texto (pode anexar) e envie.' },
    ],
  },
  {
    id: 'escalas', titulo: 'Escalas', icone: '📆', grupo: 'Administrativo', area: 'escalas', rota: '/area/escalas',
    resumo: 'Acesso ao sistema de escalas.',
    passos: [{ titulo: 'Abrir', texto: 'Clique em "Abrir Escalas ↗" para ir ao sistema de escalas.' }],
  },
  {
    id: 'diretoria', titulo: 'Diretoria', icone: '📈', grupo: 'Administrativo', area: 'diretoria', rota: '/area/diretoria',
    resumo: 'Visão geral das lojas para a diretoria.',
    passos: [
      { titulo: 'HORT de todas as lojas', texto: 'Perda por loja e situação de cada uma; toque na loja para abrir o painel dela.' },
      { titulo: 'Outros painéis', texto: 'Aplicações liberadas para a diretoria (ex.: Gestão de Frota).' },
    ],
  },

  // ---------------- Configurações ----------------
  {
    id: 'temas', titulo: 'Temas (cores do portal)', icone: '🎨', grupo: 'Configurações', rota: '/config/temas',
    resumo: 'Escolha as cores do portal (claro, escuro, Vice…).',
    passos: [{ titulo: 'Trocar', texto: 'Configurações → Temas → clique no tema. Vale só para você.' }],
  },
  {
    id: 'usuarios', titulo: 'Usuários e acessos', icone: '🔑', grupo: 'Configurações', soMaster: true, rota: '/config/usuarios',
    resumo: 'Aprovar cadastros, liberar módulos e lojas, mandar link de senha.',
    passos: [
      { titulo: 'Aprovar', texto: 'Quem se cadastrou aparece para aprovação: clique em "Aprovar" e escolha o papel.' },
      { titulo: 'Acessos', texto: 'Em "Acessos", defina o nível de cada módulo (ver, lançar, gerenciar) e as lojas/setores da pessoa.' },
      { titulo: 'Senha', texto: '"Enviar link de senha" ou "💬 Enviar pelo WhatsApp" para a pessoa criar/trocar a senha.' },
      { titulo: 'Ver como outra pessoa', texto: 'No rodapé do menu, "👁 Ver como outra pessoa…" mostra o portal como ela vê (nada é gravado nesse modo).' },
    ],
  },
  {
    id: 'admin', titulo: 'Filiais, Atividades e Backup', icone: '⚙️', grupo: 'Configurações', soMaster: true, rota: '/config',
    resumo: 'Cadastros gerais e segurança.',
    passos: [
      { titulo: 'Filiais', texto: 'Código, nome, cidade, CNPJ, se participa do HORT e a logo no mapa (Bom Dia, Atacadista, Utilidades…).' },
      { titulo: 'Atividades', texto: 'Registro de quem fez o quê no portal.' },
      { titulo: 'Backup', texto: 'Baixe uma cópia completa dos dados.' },
    ],
  },
]
