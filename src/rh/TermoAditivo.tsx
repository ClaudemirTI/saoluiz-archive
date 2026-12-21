import type { ReactNode } from 'react'
import { reaisPorExtenso } from './extenso'

// Termo Aditivo 5x2 (texto revisado enviado pelo RH em 17/12/2026). Campos vazios saem com linha para preencher à mão.

/** Sem turno cadastrado (escala da versão antiga não tem turno): sai pela entrada —
 *  antes das 10:00 = Manhã, das 10:00 em diante = Tarde. */
function turnoDoTermo(c: { turno: string | null; entrada: string | null }): string | null {
  const t = c.turno?.trim()
  if (t) return t
  const m = /^(\d{1,2}):(\d{2})/.exec(c.entrada?.trim() ?? '')
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2]) < 600 ? 'Manhã' : 'Tarde'
}

export interface Colaborador {
  id: number; nome: string; cpf: string | null; pis?: string | null; matricula?: string | null; empresa_id?: number | null; lotacao_empresa?: boolean; ctps: string | null; admissao: string | null; cargo: string | null; setor: string | null; salario: number | null
  filial_id: number | null; turno: string | null; dias_trabalho: string | null; dias_repouso: string | null; entrada: string | null
  intervalo_inicio: string | null; intervalo_fim: string | null; saida: string | null; domingo_inicio: string | null; domingo_fim: string | null; ativo: boolean
}
export interface EmpresaRH { id: number; codigo: string | null; razao_social: string; cnpj: string | null; cidade: string | null; endereco: string | null }
export interface FilialTermo { id: number; codigo: string; nome: string; cidade: string | null; endereco: string | null; cnpj: string | null; razao_social: string | null }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const cpfFmt = (c: string | null) => (c ?? '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
const cnpjFmt = (c: string | null) => (c ? c.replace(/\D/g, '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : '')
const moeda = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// valor preenchido (sublinhado) ou a linha em branco do modelo
function C({ v, linha }: { v?: string | null; linha: string }) {
  return v && v.trim() ? <span className="termo-campo">{v}</span> : <>{linha}</>
}
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>

export function FolhaTermo({ c, filial, empresa, data }: { c: Colaborador; filial?: FilialTermo; empresa?: EmpresaRH; data: string }) {
  const [a, m, d] = data.split('-')
  const adm = c.admissao ? c.admissao.split('-') : null
  // razão social da loja (cadastro de filiais); sem ela, a do modelo
  // empregadora: a empresa do relatório da folha (se veio de lá) ou a loja do colaborador
  const empregadora = empresa?.razao_social?.trim() || filial?.razao_social?.trim() || 'VENDRAMINI FILHOS LTDA'
  const cidade = empresa ? empresa.cidade : filial?.cidade
  const endereco = empresa ? empresa.endereco : filial?.endereco
  const cnpj = empresa ? empresa.cnpj : filial?.cnpj ?? null
  return (
    <article className="termo-folha">
      <h1>TERMO ADITIVO AO CONTRATO INDIVIDUAL DE TRABALHO</h1>
      <p><B>EMPREGADORA:</B> <B>{empregadora}</B>, estabelecimento de <C v={cidade} linha="______________" />/PR, com endereço na <C v={endereco} linha="______________________________" />, inscrita no CNPJ sob nº <C v={cnpjFmt(cnpj)} linha="____________________" />, neste ato representada na forma de seu contrato social.</p>
      <p><B>EMPREGADO(A):</B> <C v={c.nome} linha="______________________________" />, portador(a) da CTPS nº <C v={c.ctps} linha="________________" />, inscrito(a) no CPF sob nº <C v={cpfFmt(c.cpf)} linha="________________" />, admitido(a) em {adm ? <span className="termo-campo">{adm[2]}/{adm[1]}/{adm[0]}</span> : '____/____/______'}, na função de <C v={c.cargo} linha="______________________________" />, lotado(a) no setor de <C v={c.setor} linha="____________________" />.</p>
      <p>As partes acima qualificadas, considerando:</p>
      <p>(I) a Emenda Constitucional nº 141/2026, que reduziu a jornada semanal para 42 (quarenta e duas) horas a partir de 16/12/2026 e para 40 (quarenta) horas a partir de 16/12/2027, e garantiu 2 (dois) dias de repouso semanal remunerado;</p>
      <p>(II) o Decreto nº 13.173/2026 e a Portaria MTE nº 2.041/2026, que regulamentam a matéria;</p>
      <p>(III) que essas regras se aplicam aos contratos em vigor, sem redução de salário;</p>
      <p>resolvem celebrar o presente TERMO ADITIVO, mediante as cláusulas seguintes.</p>
      <p><B>CLÁUSULA PRIMEIRA – OBJETO: </B>Este termo adequa o contrato de trabalho do(a) <B>EMPREGADO(A)</B> às novas regras de jornada e de repouso semanal, a partir de <B>16/12/2026</B>.</p>
      <p><B>Parágrafo Único: </B>Este termo não se aplica a aprendizes, a menores de 18 (dezoito) anos, que terão instrumento próprio.</p>
      <p><B>CLÁUSULA SEGUNDA – JORNADA: </B>A jornada normal do(a) <B>EMPREGADO(A)</B> será de até 8 (oito) horas por dia, ressalvada a cláusula quinta, e de até <B>42 (quarenta e duas) horas semanais até 15/12/2027</B> e <B>40 (quarenta) horas semanais a partir de 16/12/2027</B>.</p>
      <p><B>CLÁUSULA TERCEIRA – ESCALA 5x2 E REPOUSO SEMANAL: </B>O(A) <B>EMPREGADO(A)</B> trabalhará 5 (cinco) dias por semana, com <B>2 (dois) dias de repouso semanal remunerado</B>, de 24 (vinte e quatro) horas cada, consecutivos ou não, um deles preferencialmente aos domingos. O(A) <B>EMPREGADO(A)</B> não trabalhará mais de 6 (seis) dias seguidos, e o intervalo de 11 (onze) horas entre jornadas será sempre respeitado, somado ao repouso.</p>
      <p><B>Parágrafo Primeiro: </B>Horários, turnos e folgas constarão de escala mensal elaborada pela <B>EMPREGADORA</B> e divulgada com pelo menos 10 (dez) dias de antecedência do início do mês, podendo haver revezamento dentro do horário de funcionamento da loja. A mudança para trabalho noturno depende da concordância do(a) <B>EMPREGADO(A)</B>.</p>
      <p><B>Parágrafo Segundo: </B>Os 2 (dois) dias de repouso já estão pagos no salário mensal. Faltas injustificadas podem acarretar a perda da remuneração do repouso, na forma da lei.</p>
      <p><B>CLÁUSULA QUARTA – HORÁRIO INICIAL: </B>A partir de 16/12/2026, o horário inicial do(a) <B>EMPREGADO(A)</B> será o seguinte, podendo mudar conforme a escala mensal:</p>
      <p className="termo-horario">Turno: <C v={turnoDoTermo(c)} linha="______________________________" /></p>
      <p className="termo-horario">Dias de trabalho: <C v={c.dias_trabalho} linha="____________________" /> | Dias de repouso: <C v={c.dias_repouso} linha="____________________" /></p>
      <p className="termo-horario">Entrada: <C v={c.entrada} linha="______" /> | Intervalo para refeição: das <C v={c.intervalo_inicio} linha="______" /> às <C v={c.intervalo_fim} linha="______" /> | Saída: <C v={c.saida} linha="______" /></p>
      <p className="termo-horario">Domingos (quando escalado): das <C v={c.domingo_inicio} linha="______" /> às <C v={c.domingo_fim} linha="______" /></p>
      <p><B>CLÁUSULA QUINTA – JORNADA DE ATÉ 8h24: </B>Até 15/12/2027, para completar as 42 (quarenta e duas) horas em 5 (cinco) dias, a jornada diária poderá ser de <B>até 8h24min (oito horas e vinte e quatro minutos)</B>, sem que os 24 (vinte e quatro) minutos excedentes sejam pagos como horas extras, conforme decisão liminar do Supremo Tribunal Federal (ADIs nº 8.041 e 8.042) e o acordo de compensação semanal ora ajustado entre as partes.</p>
      <p><B>Parágrafo Primeiro: </B>As horas não trabalhadas em uma semana (por exemplo, em domingos de meio período) não serão cobradas em outros dias ou semanas, nem descontadas do salário.</p>
      <p><B>Parágrafo Segundo: </B>Havendo norma coletiva sobre o tema, ou se a decisão do STF for alterada, a jornada será ajustada ao que estiver em vigor, sem redução de salário. A partir de 16/12/2027, a jornada diária será de até 8 (oito) horas.</p>
      <p><B>Parágrafo Terceiro: </B>As horas extras serão apenas eventuais. Em atividade insalubre, a jornada diária não passará de 8 (oito) horas, salvo autorização da autoridade competente ou norma coletiva.</p>
      <p><B>CLÁUSULA SEXTA – DOMINGOS E FERIADOS: </B>O trabalho aos domingos será feito em escala de revezamento, com folga no domingo pelo menos uma vez a cada 3 (três) semanas, ou com a frequência maior prevista na norma coletiva; para as empregadas, a folga coincidirá com o domingo a cada 2 (duas) semanas. O trabalho em feriados só ocorrerá quando autorizado por norma coletiva. As demais condições de trabalho em domingos e feriados seguirão a norma coletiva aplicável.</p>
      <p><B>CLÁUSULA SÉTIMA – INTERVALO: </B>Nas jornadas acima de 6 (seis) horas, inclusive as de 8h24min, haverá intervalo de 1 (uma) a 2 (duas) horas para refeição e descanso; nas jornadas acima de 4 (quatro) e até 6 (seis) horas, intervalo de 15 (quinze) minutos, inclusive em domingos e feriados. O intervalo não conta como horário de trabalho.</p>
      <p><B>CLÁUSULA OITAVA – SALÁRIO: </B>O salário mensal do(a) <B>EMPREGADO(A)</B>, hoje de {c.salario != null
        ? <B>R$ <span className="termo-campo">{moeda(Number(c.salario))}</span> (<span className="termo-campo">{reaisPorExtenso(Number(c.salario))}</span>)</B>
        : <B>R$ __________ (______________________________)</B>}, fica integralmente mantido, sem qualquer redução.</p>
      <p><B>Parágrafo Único: </B>Para calcular o valor da hora (horas extras, adicional noturno e outras verbas por hora), será usado o divisor <B>210 (duzentos e dez)</B> até 15/12/2027 e <B>200 (duzentos)</B> a partir de 16/12/2027, sem alteração do salário mensal.</p>
      <p><B>CLÁUSULA NONA – HORAS EXTRAS E TRABALHO EM DIA DE REPOUSO: </B>O(A) <B>EMPREGADO(A)</B> poderá fazer horas extras eventuais, quando solicitado, até 2 (duas) horas por dia e sem ultrapassar 10 (dez) horas no dia, pagas com o adicional da norma coletiva, nunca inferior a 50%. O trabalho em dia de repouso ou feriado sem folga compensatória na mesma semana será pago em dobro. O trabalho entre 22h e 5h terá adicional noturno e hora noturna reduzida.</p>
      <p><B>CLÁUSULA DÉCIMA – CONTROLE DE PONTO: </B>O(A) <B>EMPREGADO(A)</B> deverá registrar pessoalmente todas as entradas, saídas e intervalos, inclusive em domingos e feriados, sendo proibido que outra pessoa o faça em seu lugar, e deverá conferir o espelho de ponto todo mês, avisando o RH de qualquer erro.</p>
      <p><B>CLÁUSULA DÉCIMA PRIMEIRA – CLÁUSULAS ALTERADAS: </B>Ficam substituídas por este termo as regras do contrato que previam 44 (quarenta e quatro) horas semanais, trabalho de segunda a sábado, um único dia de repouso, banco de horas ou compensação individual de horas, em especial os parágrafos primeiro, segundo e terceiro da cláusula quarta do contrato original. As demais cláusulas continuam válidas.</p>
      <p><B>CLÁUSULA DÉCIMA SEGUNDA – VIGÊNCIA: </B>Este termo vale a partir de 16/12/2026, ainda que assinado depois.</p>
      <p>E, por estarem de acordo, as partes assinam o presente termo em 2 (duas) vias de igual teor e forma, ficando uma via com cada parte.</p>
      <p className="termo-local"><C v={cidade} linha="______________" />/PR, {data ? <span className="termo-campo">{Number(d)} de {MESES[Number(m) - 1]} de {a}</span> : '____ de ______________ de ______'}.</p>
      <div className="termo-assinaturas">
        <div><span>_____________________________________________</span><B>{empregadora}</B></div>
        <div><span>_____________________________________________</span><B>EMPREGADO(A)</B>{c.nome && <small>{c.nome}</small>}</div>
      </div>
      <p><B>TESTEMUNHAS:</B></p>
      <p>1. ___________________________ Nome: __________________ CPF: ______________</p>
      <p>2. ___________________________ Nome: __________________ CPF: ______________</p>
    </article>
  )
}
