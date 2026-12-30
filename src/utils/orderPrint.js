import { parseItensDoPedido } from './orderItems';
import { numeroPedido } from './pedidoNumero';
import { telefoneFormatado } from './telefone';
// Impressão do pedido (comanda) e "sumir do aparelho".
//
// IMPRIMIR: monta uma via simples de 80mm e manda pra impressora pelo próprio
// navegador (window.print). Serve tanto pra impressora térmica quanto pra uma
// folha A4 comum — não depende de app nem de driver especial.
//
// OCULTAR: some com o pedido SÓ NESTE APARELHO (localStorage). Não mexe no
// banco: o pedido continua existindo pro admin, pro cliente, pro financeiro e
// nos outros dispositivos do parceiro. É diferente de "Arquivar" (que grava
// archived_at no servidor e vale pra todo mundo).

const HIDDEN_KEY = 'inksa.parceiro.pedidosOcultos';

export function getHiddenOrderIds() {
  try {
    const arr = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]');
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function hideOrderLocally(orderId) {
  const set = getHiddenOrderIds();
  set.add(String(orderId));
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...set])); } catch { /* storage cheio/bloqueado */ }
  return set;
}

export function unhideAllOrders() {
  try { localStorage.removeItem(HIDDEN_KEY); } catch { /* ignore */ }
  return new Set();
}

// ⚠️ ESTE `brl` NÃO É O DE `utils/dinheiro.js`, E NÃO DEVE SER TROCADO POR ELE.
// Aqui o texto vai pra impressora térmica. O `Intl` devolve ESPAÇO DURO
// (U+00A0) entre o "R$" e o número, e impressora térmica trabalha em CP850/
// CP437, onde esse caractere não existe: sai caixinha ou nada. Espaço comum,
// escrito à mão, é o que atravessa. Se um dia precisar de separador de milhar,
// use `numeroBR(v)` de dinheiro.js e monte o "R$ " aqui.
const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',')}`;

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// A leitura dos itens mora em utils/orderItems.js — havia quatro cópias deste
// parser no app e uma delas estava errada, deixando o card do pedido sem itens.
//
// A taxa de entrega é lida (incluirTaxa) mas NÃO vai pra lista de itens: ela
// tem linha própria no rodapé. O checkout grava o frete como um item além de
// gravá-lo em delivery_fee, então imprimir os dois fazia o papel mostrar
// "1x Taxa de Entrega R$ 8,30" e logo abaixo "Entrega R$ 8,30" — o total
// fechava, mas quem lê vê o frete cobrado duas vezes e vem perguntar.
//
// Ler a taxa mesmo assim serve de rede: se delivery_fee vier vazio num pedido
// (formatos antigos), o valor do item vira a linha de Entrega e o recibo
// continua fechando. Era esse o motivo do incluirTaxa desde o começo.
function parseItems(raw) {
  const todos = parseItensDoPedido(raw, { incluirTaxa: true });
  const itens = todos.filter((it) => !it.ehTaxa).map((it) => ({
    quantidade: it.quantidade,
    nome: it.nome,
    preco: it.preco,
    // As escolhas TÊM que sair impressas. Se o cliente pede coxa com molho
    // barbecue e a comanda mostra só "Frango frito", a cozinha faz errado — e
    // o app leva a culpa por um pedido que registrou certo.
    opcoes: it.opcoes || [],
    preco_base: it.preco_base,
  }));
  const taxaNosItens = todos
    .filter((it) => it.ehTaxa)
    .reduce((s, it) => s + it.preco * it.quantidade, 0);
  return { itens, taxaNosItens };
}

const METODOS = { cash: 'Dinheiro', pix: 'PIX', credit: 'Cartão de crédito', debit: 'Cartão de débito' };

// JÁ PAGO OU A COBRAR — a pergunta que a comanda precisa responder.
//
// 29/12/2026: a Moretti leu "Pagamento: Cartão de crédito" no pedido #1062 e
// levou a maquininha junto com a entrega pra cobrar na porta. O pedido estava
// pago no Asaas desde o checkout. O papel dizia a verdade e ainda assim
// induziu ao erro: o nome do método não diz QUANDO ele foi usado, e quem sai
// com a sacola lê "cartão" como "vai passar cartão". O cliente quase pagou
// duas vezes pelo mesmo lanche.
//
// Pagar na entrega SÓ existe em DINHEIRO (payment_method='cash'): maquininha
// não está no fluxo, nunca esteve. Todo o resto é cobrado no checkout, antes
// de o pedido aparecer pro parceiro — o GET /api/orders filtra
// `status != 'awaiting_payment'`, então uma comanda impressa é, por
// construção, de um pedido pago. O app do cliente já decide igual, em
// OrderTrackingPage: `pagouOnline = método !== 'cash'`.
//
// O status_pagamento entra como segunda trava, e chega aqui porque o SELECT do
// backend é `o.*`. Se ele não vier 'approved' num método online (formato
// antigo, estorno), o papel NÃO afirma que está pago: manda conferir no
// painel, que é a única saída honesta.
function situacaoDoPagamento(order) {
  const metodo = String(order?.payment_method || '').toLowerCase();
  const rotulo = METODOS[metodo] || order?.payment_method || '-';
  const pago = String(order?.status_pagamento || '').toLowerCase();

  if (metodo === 'cash') return { tipo: 'cobrar', rotulo };
  if (pago === 'approved') return { tipo: 'pago', rotulo };
  return { tipo: 'incerto', rotulo };
}

export function printOrder(order, restaurantName = '', entregaPropria = false) {
  const { itens, taxaNosItens } = parseItems(order?.items);
  // Subtotal e frete caem pro que dá pra calcular quando o campo não vem. Um
  // recibo cujas linhas não somam o TOTAL vira discussão no balcão, e a loja
  // não tem como provar nada — então é melhor derivar do que deixar em branco.
  const somaDosItens = itens.reduce((s, i) => s + i.preco * i.quantidade, 0);
  const subtotal = Number(order?.total_amount_items ?? 0) || somaDosItens;
  const frete = Number(order?.delivery_fee ?? 0) || taxaNosItens;
  const total = Number(order?.total_amount ?? 0);
  const pagamento = situacaoDoPagamento(order);
  const trocoPara = Number(order?.change_for ?? 0);
  const cliente = order?.client_name || order?.client_first_name || 'Cliente';
  // O cupom é o papel que vai JUNTO com a entrega. Quem está na rua não tem
  // o painel aberto, então o telefone impresso é o único contato que ele
  // carrega quando o endereço não bate — foi o que faltou em 21/12/2026.
  const telefoneTxt = telefoneFormatado(order?.client_phone);
  const quando = order?.created_at ? new Date(order.created_at).toLocaleString('pt-BR') : '';

  let endereco = order?.delivery_address;
  if (typeof endereco === 'string') { try { endereco = JSON.parse(endereco); } catch { /* texto puro */ } }
  const enderecoTxt = typeof endereco === 'object' && endereco
    ? [endereco.street, endereco.number, endereco.neighborhood, endereco.city].filter(Boolean).join(', ')
    : (endereco || '');

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Pedido ${escapeHtml(numeroPedido(order))}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  * { box-sizing: border-box; }
  /* Texto QUEBRA, sempre. Numa bobina de 80mm o papel não tem "resto" à
     direita: o que passar da margem simplesmente não é impresso. E o campo
     mais perigoso é a observação do cliente, que é texto livre — basta ele
     digitar sem espaço (ou colar um link) que vira uma palavra só, larga
     demais, e a instrução some do papel bem na hora que a cozinha precisa
     dela. overflow-wrap:anywhere autoriza cortar no meio da palavra quando
     não há outro lugar pra quebrar. */
  body { font-family: ui-monospace, "Courier New", monospace; font-size: 12px; color: #000; margin: 0;
         overflow-wrap: anywhere; word-break: break-word; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
  .sub { text-align: center; font-size: 11px; margin-bottom: 8px; }
  /* O NÚMERO DO PEDIDO É O MAIOR ELEMENTO DA COMANDA, e isso é de propósito.
     Ele estava em 11px ao lado da data. Numa pilha de bobinas em cima do
     balcão, com o entregador esperando e dizendo "pedido mil e dois", 11px no
     meio de outros 11px não identifica nada — a pessoa tem que pegar papel por
     papel e chegar perto. Em 26px, ela acha de longe, com a mão. É a única
     informação da comanda que serve pra ESCOLHER entre comandas; todo o resto
     só é lido depois que a certa já está na mão. */
  .pedido { text-align: center; font-size: 26px; font-weight: bold; line-height: 1.1;
            letter-spacing: 1px; margin: 2px 0 4px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 8px 0; }
  .linha { display: flex; justify-content: space-between; gap: 8px; }
  /* Coluna da esquerda pode encolher. Sem o min-width:0, um nome de item
     comprido empurra o valor pra fora do papel em vez de quebrar. */
  .linha > span:first-child { min-width: 0; }
  /* O valor nunca quebra. Com nome de item comprido, o "R$" ficava numa linha
     e os centavos na outra — numa comanda impressa isso parece defeito de
     impressora, e o cliente vem perguntar. */
  .linha > span:last-child { white-space: nowrap; }
  .item { margin-bottom: 3px; }
  /* Negrito e recuado: numa bobina de 80mm em cozinha corrida, a escolha do
     cliente precisa saltar da linha do item, não se esconder nela. */
  /* Recuada e em negrito: numa bobina de 80mm em cozinha corrida, a escolha
     do cliente precisa saltar da linha do item. O padding-left desloca só o
     nome — o valor continua alinhado à direita com os outros, senão a coluna
     de preços fica torta. */
  .opcoes { margin: -1px 0 4px 0; padding-left: 12px; font-size: 11px; font-weight: bold; }
  .total { font-size: 14px; font-weight: bold; }
  .obs { border: 1px dashed #000; padding: 4px; margin-top: 6px; }
  /* ⚠️ NA ENTREGA PRÓPRIA O CÓDIGO DE RETIRADA NÃO VAI NA COMANDA
     (07/10/2026). Ele existe pro entregador da Inksa digitar no app dele — e
     na entrega própria não há entregador da Inksa. O papel mandava "informe ao
     entregador, ele digita no app dele", e a loja ficava procurando alguém que
     nunca ia aparecer. O que ela precisa é o código do CLIENTE, pedido na
     porta e digitado no painel; é isso que o bloco diz agora.

     CÓDIGO DE RETIRADA NA COMANDA (25/09/2026, pedido do Diego).
     Existe porque quem está no balcão com a bobina na mão não deveria ter que
     abrir o aplicativo pra ler quatro dígitos. A comanda já é o papel que a
     pessoa pega pra achar o pedido; o código estar nela fecha o passo no mesmo
     lugar. Emoldurado e em 20px pra achar de relance numa pilha.

     ⚠️ QUEM SEGURA ESTE PAPEL PODE LER O CÓDIGO. Se a comanda for grampeada
     na sacola, o entregador lê sozinho em vez de a loja mostrar — e aí a
     conferência vira teatro. O estrago é limitado (a API só aceita o código
     do entregador JÁ ATRIBUÍDO àquele pedido, então ninguém rouba entrega com
     isso; o que se perde é a prova de que ele esteve no balcão). Se um dia
     isso importar, esta via é a DA LOJA e a sacola leva outra sem o bloco. */
  .retirada { border: 2px solid #000; padding: 4px; margin-top: 8px; text-align: center; }
  .retirada .cod { font-size: 20px; font-weight: bold; letter-spacing: 4px; line-height: 1.2; }
  .retirada .rot { font-size: 10px; }
  /* Caixa do pagamento: a MESMA moldura do código de retirada, porque pesa o
     mesmo — é o que a pessoa precisa ver antes de sair com a sacola, não
     enquanto confere a cozinha. A linha "Pagamento: X" continua existindo
     acima, no meio dos valores; ela é o registro. Esta caixa é a instrução. */
  .pgto { border: 2px solid #000; padding: 4px; margin-top: 8px; text-align: center; }
  .pgto .forte { font-size: 15px; font-weight: bold; line-height: 1.25; }
  .pgto .val { font-size: 20px; font-weight: bold; line-height: 1.2; }
  .pgto .rot { font-size: 10px; }
  .rodape { text-align: center; margin-top: 10px; font-size: 11px; }
</style></head>
<body>
  <h1>${escapeHtml(restaurantName || 'Inksa Delivery')}</h1>
  <div class="pedido">PEDIDO ${escapeHtml(numeroPedido(order))}</div>
  <div class="sub">${escapeHtml(quando)}</div>
  <hr>
  <div><strong>Cliente:</strong> ${escapeHtml(cliente)}</div>
  ${telefoneTxt ? `<div><strong>Contato:</strong> ${escapeHtml(telefoneTxt)}</div>` : ''}
  ${enderecoTxt ? `<div><strong>Entrega:</strong> ${escapeHtml(enderecoTxt)}</div>` : ''}
  <hr>
  ${itens.length
    // Item na linha de cima com o preço DELE; cada escolha na sua própria
    // linha, com o que ela somou. Sem isso o parceiro vê 52,50 e não sabe
    // quanto foi da pizza e quanto foi do adicional.
    ? itens.map((i) => (
        `<div class="item linha"><span>${i.quantidade}x ${escapeHtml(i.nome)}</span>` +
        `<span>${brl((i.opcoes?.length ? i.preco_base : i.preco) * i.quantidade)}</span></div>` +
        (i.opcoes || []).map((o) => (
          `<div class="opcoes linha"><span>+ ${escapeHtml(
            o.qtd > 1 ? `${o.qtd}x ${o.nome}` : o.nome)}</span>` +
          `<span>${o.valor > 0 ? brl(o.valor * i.quantidade) : ''}</span></div>`
        )).join('')
      )).join('')
    : '<div class="item">(sem itens detalhados)</div>'}
  <hr>
  ${subtotal ? `<div class="linha"><span>Subtotal</span><span>${brl(subtotal)}</span></div>` : ''}
  ${frete ? `<div class="linha"><span>Entrega</span><span>${brl(frete)}</span></div>` : ''}
  <div class="linha total"><span>TOTAL</span><span>${brl(total)}</span></div>
  <div class="linha"><span>Pagamento</span><span>${escapeHtml(pagamento.rotulo)}</span></div>
  ${pagamento.tipo === 'pago' ? `<div class="pgto">
    <div class="forte">JÁ PAGO PELO APP</div>
    <div class="rot">NÃO COBRAR NA ENTREGA</div>
  </div>` : ''}
  ${pagamento.tipo === 'cobrar' ? `<div class="pgto">
    <div class="rot">COBRAR NA ENTREGA, EM DINHEIRO</div>
    <div class="val">${brl(total)}</div>
    ${trocoPara > 0 ? `<div class="rot">Levar troco para ${brl(trocoPara)}</div>` : ''}
  </div>` : ''}
  ${pagamento.tipo === 'incerto' ? `<div class="pgto">
    <div class="forte">PAGAMENTO NÃO CONFIRMADO</div>
    <div class="rot">Confira no painel antes de entregar.</div>
  </div>` : ''}
  ${order?.notes ? `<div class="obs"><strong>Obs:</strong> ${escapeHtml(order.notes)}</div>` : ''}
  ${order?.pickup_code && !entregaPropria ? `<div class="retirada">
    <div class="rot">CODIGO DE RETIRADA</div>
    <div class="cod">${escapeHtml(String(order.pickup_code))}</div>
    <div class="rot">Informe ao entregador. Ele digita no app dele.</div>
  </div>` : ''}
  ${entregaPropria ? `<div class="retirada">
    <div class="rot">ENTREGA SUA</div>
    <div class="rot">Ao entregar, peca o codigo ao cliente e digite no painel.</div>
  </div>` : ''}
  <div class="rodape">Inksa Delivery</div>
</body></html>`;

  // iframe escondido em vez de window.open: popup costuma ser bloqueado e, no
  // app (WebView), abrir aba nova nem sempre funciona.
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) { document.body.removeChild(frame); return false; }
  doc.open(); doc.write(html); doc.close();
  frame.contentWindow.focus();
  try {
    frame.contentWindow.print();
  } catch {
    // A WebView do Android nem sempre implementa print(). Quem avisa o
    // usuário é a tela, com ehAplicativo() — aqui só não deixa estourar.
    document.body.removeChild(frame);
    return false;
  }
  // Só remove depois da caixa de impressão fechar (senão cancela o job).
  setTimeout(() => { try { document.body.removeChild(frame); } catch { /* já removido */ } }, 60000);
  return true;
}

/**
 * Está rodando DENTRO do aplicativo instalado (WebView), e não no navegador?
 *
 * Importa por um motivo só: a WebView do Android não implementa a impressão.
 * O Chrome implementa; ela não. Então o botão apertava e não acontecia
 * absolutamente nada — sem erro, sem aviso, sem impressão. A parceira conclui
 * que o sistema é quebrado, e ela está certa.
 *
 * Não dá pra detectar a falha depois de chamar print(): quando ela não existe,
 * a chamada simplesmente não faz nada e não avisa. Por isso a tela pergunta
 * ANTES e explica o caminho que funciona.
 *
 * Dois sinais porque nenhum é garantido sozinho: a ponte do Capacitor (que só
 * existe no app) e o marcador "wv" que o Android põe no user-agent da WebView.
 */
export function ehAplicativo() {
  try {
    if (window.Capacitor?.isNativePlatform?.()) return true;
    return / wv\)|; wv;/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

/** Endereço pra abrir no navegador quando a impressão não rola no app. */
export const ENDERECO_WEB = 'restaurante.inksadelivery.com.br';

/**
 * Abre o painel no NAVEGADOR DE VERDADE (Chrome), fora da WebView.
 *
 * Existe porque mandar a parceira DIGITAR um endereço no meio do movimento é
 * pedir pra ela desistir. Em 13/09/2026 a Me Mimei apertou imprimir, não saiu
 * nada, apareceu só um aviso azul dizendo "abra no navegador" — e ela leu
 * aquilo como erro do sistema. Estava certa: um aviso que dá trabalho pra
 * pessoa resolver não é aviso, é desculpa.
 *
 * ⚠️ `_system` é o que tira do WebView. `window.open(url)` puro abriria
 * DENTRO do app, onde a impressão continua não existindo — ou seja, daria o
 * mesmo nada de antes, só que com mais passos.
 *
 * ⚠️ Ela vai precisar entrar de novo lá. App instalado e navegador têm
 * armazenamentos separados, então a sessão não atravessa. Não dá pra evitar
 * daqui; o texto da tela é que precisa avisar, pra não parecer que a senha
 * parou de funcionar.
 */
export function abrirNoNavegador() {
  const url = `https://${ENDERECO_WEB}`;
  try {
    if (window.Capacitor?.Plugins?.Browser?.open) {
      window.Capacitor.Plugins.Browser.open({ url });
      return true;
    }
  } catch { /* sem plugin: cai no window.open abaixo */ }
  try {
    return !!window.open(url, '_system') || !!window.open(url, '_blank');
  } catch {
    return false;
  }
}
