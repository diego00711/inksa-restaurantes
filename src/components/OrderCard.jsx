// src/components/OrderCard.jsx  ✅ PATCH

import React, { useState } from 'react';
import { Package, CheckCircle, Printer, ShieldCheck, ShieldAlert, Hand, MessageCircle } from 'lucide-react';
import { orderService } from '../services/orderService';
import { parseItensDoPedido } from '../utils/orderItems';
import { numeroPedido } from '../utils/pedidoNumero';
import { brl } from '../utils/dinheiro';
import { telefoneFormatado, linkWhatsApp } from '../utils/telefone';

const StatusBadge = ({ status }) => {
  const statusColors = {
    'Pendente': 'bg-yellow-100 text-yellow-800',
    'Aceito': 'bg-blue-100 text-blue-800',
    'Preparando': 'bg-indigo-100 text-indigo-800',
    'Pronto': 'bg-purple-100 text-purple-800',
    'Aguardando Retirada': 'bg-pink-100 text-pink-800',
    'Saiu para Entrega': 'bg-orange-100 text-orange-800',
    'Entregue': 'bg-green-100 text-green-800',
    'Concluído': 'bg-green-100 text-green-800',
    'Cancelado': 'bg-red-100 text-red-800',
  };
  return (
    <span className={`px-2 py-1 text-xs font-semibold rounded-full whitespace-nowrap ${statusColors[status] || 'bg-gray-100 text-gray-800'}`}>
      {status}
    </span>
  );
};

export default function OrderCard({ order, isOwnDelivery = false, onUpdateStatus, onViewDetails, onConfirmPickup, onConfirmDelivery, onAcceptOrder, onPrint }) {
  // RETIRADA NO LOCAL é do PEDIDO, não da loja: a mesma loja tem pedidos de
  // entrega e de retirada ao mesmo tempo. Por isso não dá pra reaproveitar o
  // isOwnDelivery, que é uma configuração da loja inteira.
  const ehRetirada = !!order?.is_pickup;
  const [estimatedTime, setEstimatedTime] = useState(20);
  // Campo livre para quem passa de uma hora. Nasceu do mercado: os botões
  // fixos param em 60 min, e separar uma compra grande leva mais que isso.
  // Sem isto o dono escolhia 60 sabendo que era mentira — e quem paga o preço
  // da estimativa errada é o cliente, que fica olhando o relógio.
  const [outroAberto, setOutroAberto] = useState(false);
  const [outroTexto, setOutroTexto] = useState('');
  // Trava de clique único: sem isto, dois toques rápidos em Aceitar/Pronto/etc.
  // disparam a mesma ação 2x e o backend devolve erro (status já mudou),
  // confundindo o dono. Enquanto uma ação está em voo, todos os botões travam.
  const [busy, setBusy] = useState(false);
  // 'enviando' | 'ok' | 'erro'. Local, e não um callback vindo da página como
  // os outros botões deste card, de propósito: este sinal não muda nada na
  // lista de pedidos, então não há o que a página precise recarregar. Puxar
  // uma prop por OrdersPage -> colProps -> Col só pra isso seria mais código
  // em mais lugares pra quebrar, sem nada em troca.
  const [parado, setParado] = useState(null);

  // PEDIDO EM DINHEIRO: a loja tem que confirmar que conferiu.
  //
  // Em 21/12/2026 alguém de fora abriu 9 contas com e-mail descartável e
  // despejou 8 pedidos no Burguer recanto, todos para o mesmo endereço
  // inventado e sem telefone de verdade. A loja produziu e mandou o motoboy
  // antes de descobrir. Nos pedidos em dinheiro NÃO existe pagamento preso
  // na plataforma para devolver: o prejuízo é a comida e a corrida.
  //
  // O aviso explica isso e a marcação segura o botão de aceitar. É atrito de
  // propósito, no único instante em que ele ainda evita alguma coisa: antes
  // de a comida entrar na chapa. Depois de aceito, não há mais o que fazer.
  const ehDinheiro = order.payment_method === 'cash';
  const [cienteDinheiro, setCienteDinheiro] = useState(false);
  const run = async (fn, ...args) => {
    if (busy || !fn) return;
    setBusy(true);
    try { await fn(...args); }
    catch { /* o toast de erro é tratado na página; aqui só libera o botão */ }
    finally { setBusy(false); }
  };
  // ⚠️ order.status aqui é exibido em PT-BR; ao enviar para API usamos os nomes internos (inglês)

  const getNextAction = () => {
    switch (order.status) {
      case 'Pendente':
        // ✅ primeiro vai para "accepted"
        return { text: 'Aceitar', nextStatus: 'accepted' };
      case 'Aceito':
        return { text: 'Preparar', nextStatus: 'preparing' };
      case 'Preparando':
        return { text: 'Pronto', nextStatus: 'ready' };
      case 'Pronto':
        // RETIRADA NO LOCAL: não há entrega nenhuma. O pedido fica pronto no
        // balcão até o cliente aparecer, e fecha com o código que ELE mostra.
        // Por isso para direto aqui, sem passar por "Saiu para Entrega".
        if (ehRetirada) return { text: '✅ Confirmar Retirada', confirmDelivery: true };
        // ENTREGA PRÓPRIA: o restaurante despacha com a própria moto —
        // "Saiu para Entrega" direto, sem esperar entregador Inksa.
        if (isOwnDelivery) return { text: '🛵 Saiu para Entrega', nextStatus: 'delivering' };
        // ✅ não existe "ready_for_pickup"; usar accepted_by_delivery
        // o backend permite ready -> accepted_by_delivery via PUT /status
        return { text: 'Aguardar Retirada', nextStatus: 'accepted_by_delivery' };
      case 'Saiu para Entrega':
      case 'delivering':
        // ENTREGA PRÓPRIA: o restaurante fecha a entrega, mas com o código que
        // o CLIENTE mostra — é a prova de que o motoboy dele entregou mesmo.
        // Por isso abre o modal em vez de mudar o status direto.
        if (isOwnDelivery) return { text: '✅ Confirmar Entrega', confirmDelivery: true };
        return null;
      default:
        return null;
    }
  };

  // Botão de confirmar retirada só no fluxo COM entregador Inksa. Na entrega
  // própria não existe retirada por entregador — o restaurante leva ele mesmo.
  // Na RETIRADA NO LOCAL também não: não existe entregador para retirar.
  const shouldShowPickupButton = () => {
    if (isOwnDelivery || ehRetirada) return false;
    return order.status === 'Aguardando Retirada' || order.status === 'accepted_by_delivery';
  };

  const mainAction = getNextAction();
  // Era `order.items?.items` — esperava objeto aninhado, mas o pedido chega
  // como array. O restaurante via o pedido SEM NENHUM ITEM: só valor e nome do
  // cliente, sem saber o que preparar. Agora usa o parser único.
  const orderItems = parseItensDoPedido(order.items);
  const showPickupButton = shouldShowPickupButton();
  // Depois que o pedido SAIU PARA ENTREGA (em rota), o restaurante não pode mais
  // cancelar — o pedido já está com o entregador/cliente. Esconde o botão.
  const isEnRoute = ['Saiu para Entrega', 'delivering', 'Entregando'].includes(order.status);

  return (
    <div className={`bg-white rounded-lg shadow-sm p-4 flex flex-col gap-3 hover:shadow-lg transition-shadow duration-200 ${order.status === 'Pendente' ? 'ring-2 ring-green-400 pedido-chamando' : ''}`}>
      <div className="cursor-pointer" onClick={() => onViewDetails(order)}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-bold text-gray-800 truncate">
            Pedido {numeroPedido(order)}
          </h3>
          <StatusBadge status={order.status} />
        </div>

        {/* RETIRADA precisa gritar. Um pedido de retirada tratado como entrega
            fica esperando um entregador que nunca vem, e o cliente chega no
            balcão para buscar algo que ninguém separou. */}
        {ehRetirada && (
          <p className="mb-2 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-amber-800 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5">
            🛍️ Retirada no local — o cliente vem buscar
          </p>
        )}

        {/* Prova de entrega. Fica visível justamente pra quem quis a trava: o
            dono vê quais entregas o motoboy dele fechou sem o código. */}
        {order.delivery_confirmed_by === 'code' && (
          <p className="mb-2 inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
            <ShieldCheck size={12} />
            Cliente confirmou com o código
          </p>
        )}
        {order.delivery_confirmed_by === 'partner_no_code' && (
          <p
            className="mb-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5"
            title={order.delivery_confirm_note || ''}
          >
            <ShieldAlert size={12} />
            Fechado sem o código
          </p>
        )}

        <div className="text-xs text-gray-600 space-y-1">
          <p className="truncate">
            <span className="font-semibold">Cliente:</span>{' '}
            {order.client_name || order.client_first_name || (order.client_id ? String(order.client_id).substring(0, 20) + '...' : 'N/A')}
          </p>

          {/* CONTATO DO CLIENTE. O número fica à vista para quem vai ligar do
              fixo da loja, e o botão abre a conversa para quem usa o celular.
              Sem telefone não desenhamos botão morto: o aviso explica por quê. */}
          {order.client_phone ? (
            <p className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold">Contato:</span>
              <a
                href={`tel:${order.client_phone}`}
                className="tabular-nums text-gray-800 hover:underline"
              >
                {telefoneFormatado(order.client_phone)}
              </a>
              {linkWhatsApp(order.client_phone) && (
                <a
                  href={linkWhatsApp(
                    order.client_phone,
                    `Olá! Aqui é sobre o seu pedido ${numeroPedido(order)} no Inksa Delivery.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle size={12} />
                  WhatsApp
                </a>
              )}
            </p>
          ) : (
            <p className="text-amber-700">
              <span className="font-semibold">Contato:</span> sem telefone no cadastro
            </p>
          )}

          {orderItems.length > 0 && (
            <div className="mt-1">
              <p className="font-semibold text-gray-700 mb-0.5">Itens:</p>
              <ul className="list-none space-y-0.5">
                {orderItems.slice(0, 3).map((item, index) => (
                  <li key={index} className="text-xs truncate pl-2">
                    • {item.quantidade}x {item.nome}
                  </li>
                ))}
                {orderItems.length > 3 && (
                  <li className="text-xs text-gray-500 pl-2">
                    + {orderItems.length - 3} item(ns)
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Observação do cliente (ex.: "sem cebola") — destacada pra cozinha
              ver sem precisar abrir o detalhe. Vem de orders.notes. */}
          {order.notes && String(order.notes).trim() && (
            <div className="mt-2 rounded-md bg-amber-50 border border-amber-200 px-2 py-1.5">
              <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wide mb-0.5">📝 Observação</p>
              <p className="text-xs text-amber-900 italic whitespace-pre-wrap break-words">{order.notes}</p>
            </div>
          )}
        </div>
      </div>

      <div className="border-t pt-3 flex flex-col gap-2">
        <p className="text-lg font-bold text-gray-900">
          {brl(order.total_amount)}
        </p>

        {/* ── QUEM VEM BUSCAR ──────────────────────────────────────────────
            Antes o parceiro não fazia ideia de quem ia aparecer no balcão:
            batia uma pessoa de capacete pedindo um pedido, e a única
            conferência era o código. Com o nome, a foto e a placa, a loja
            reconhece antes de perguntar — e a moto na porta bate com a moto
            do pedido.

            Só aparece depois que alguém aceita a corrida (courier_first_name
            vem NULL enquanto não há entregador). O bloco some sozinho na
            entrega própria, onde não existe entregador Inksa. */}
        {order.courier_first_name && (
          <div className="flex items-center gap-2.5 rounded-lg bg-gray-50 p-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 text-sm font-bold text-orange-700">
              {order.courier_avatar
                ? <img src={order.courier_avatar} alt="" className="h-full w-full object-cover" />
                : String(order.courier_first_name).charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-gray-800">
                {order.courier_first_name} {order.courier_last_name || ''}
              </p>
              <p className="truncate text-xs text-gray-500">
                {[
                  order.courier_vehicle,
                  order.courier_plate ? String(order.courier_plate).toUpperCase() : null,
                ].filter(Boolean).join(' · ') || 'vem buscar'}
              </p>
            </div>
            {/* Nota só quando existe. "0,0 ★" num entregador que ainda não foi
                avaliado não é informação, é acusação. */}
            {Number(order.courier_rating) > 0 && (
              <span className="shrink-0 text-xs font-bold text-gray-600">
                {Number(order.courier_rating).toFixed(1)} ★
              </span>
            )}
          </div>
        )}

        {/* Payment method badge */}
        {(() => {
          const method = order.payment_method;
          if (method === 'cash') {
            // O troco NÃO aparece pro restaurante — quem leva o troco é o
            // entregador, então esse dado fica só no app do entregador. Aqui só
            // sinaliza que o pagamento é em dinheiro.
            return (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-800 bg-green-100 px-2 py-1 rounded-full w-fit">
                💵 Dinheiro — recebido na entrega
              </span>
            );
          }
          if (method === 'pix') {
            return (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 bg-blue-100 px-2 py-1 rounded-full w-fit">
                📱 PIX
              </span>
            );
          }
          if (method === 'credit' || method === 'debit') {
            return (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-purple-800 bg-purple-100 px-2 py-1 rounded-full w-fit">
                💳 Cartão
              </span>
            );
          }
          return null;
        })()}

        {/* O CÓDIGO DA RETIRADA, PRA MOSTRAR NO BALCÃO (20/09/2026).

            A conferência inverteu: antes o entregador mostrava o número e o
            parceiro digitava; agora o parceiro mostra e o entregador digita no
            app dele. A troca tira o trabalho de quem está no aperto — a chapa
            cheia, o pedido saindo — e passa pra quem está parado esperando.

            ⚠️ ELE JÁ FOI MUITO MAIOR (25/09/2026). Era um bloco centralizado
            com o número em 3xl e duas linhas de explicação, porque eu supus
            que precisava ser "legível de longe". O Diego usou no balcão de
            verdade e pediu pra encolher: o entregador está a um metro, não a
            cinco, e o bloco empurrava os botões pra fora da coluna do quadro.
            Uma linha só, com o número ainda grande o suficiente pra ler à
            distância de um balcão. Uso real ganha da suposição. */}
        {/* "ESTÁ PARADO": o canal que faltava pra loja.
            Só enquanto ela ESPERA alguém da Inksa vir buscar. Na entrega
            própria quem busca é ela mesma; na retirada no local é o cliente —
            nos dois casos não há o que sinalizar, e um botão que não resolve
            nada é pior que botão nenhum. */}
        {!isOwnDelivery && !ehRetirada
          && ['Pronto', 'ready', 'Aguardando Retirada', 'accepted_by_delivery'].includes(order.status)
          && (
          <div onClick={(e) => e.stopPropagation()}>
            {parado === 'ok' ? (
              <p className="flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-800 border border-green-200">
                <CheckCircle size={13} className="shrink-0" />
                Avisamos a Inksa. Já estão olhando este pedido.
              </p>
            ) : (
              <button
                onClick={async () => {
                  setParado('enviando');
                  try {
                    await orderService.sinalizarParado(order.id);
                    setParado('ok');
                  } catch {
                    setParado('erro');
                  }
                }}
                disabled={parado === 'enviando'}
                className="w-full min-h-[44px] px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Hand size={13} />
                {parado === 'enviando' ? 'Avisando...'
                  : parado === 'erro' ? 'Não deu, toque pra tentar de novo'
                  : 'Este pedido está parado, avisar a Inksa'}
              </button>
            )}
          </div>
        )}

        {showPickupButton && order.pickup_code && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-purple-700 leading-tight">
              Mostre ao<br />entregador
            </span>
            <span className="text-2xl font-extrabold tracking-[0.2em] text-purple-800 select-all">
              {order.pickup_code}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
          {/* O botão continua aqui como PLANO B: se o app do entregador estiver
              sem sinal no balcão, o parceiro ainda consegue liberar digitando o
              código. Tirar a saída de emergência junto com a mudança deixaria o
              pedido preso justo no pior momento.

              ⚠️ MENOS PESO, MESMO ALVO DE TOQUE (25/09/2026). Saiu de borda
              dupla + text-sm pra borda fina + text-xs em cinza: é saída de
              emergência, e emergência que parece o caminho normal faz gente
              usar por engano — aqui, o parceiro confirmando a retirada sozinho
              em vez de o entregador digitar, que é justamente o que a inversão
              veio evitar.
              O `min-h-[44px]` FICA: encolher o alvo do dedo pra economizar
              pixel é trocar um problema de estética por um de uso. */}
          {showPickupButton && onConfirmPickup ? (
            <button
              onClick={() => run(onConfirmPickup, order)}
              disabled={busy}
              className="w-full px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 hover:text-purple-700 hover:border-purple-300 transition-all flex items-center justify-center gap-1.5 min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Package size={13} />
              Confirmar aqui (se o app dele falhar)
            </button>
          ) : order.status === 'Pendente' ? (
            /* One-touch accept: time picker + big green button */
            <div className="space-y-2">
              <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Tempo estimado de preparo</p>
              <div className="flex gap-1.5 flex-wrap">
                {[10, 20, 30, 45, 60].map((t) => (
                  <button
                    key={t}
                    onClick={() => { setEstimatedTime(t); setOutroAberto(false); }}
                    className={`flex-1 min-w-[2.5rem] py-1.5 text-xs font-bold rounded-lg transition-all ${
                      estimatedTime === t && !outroAberto
                        ? 'bg-orange-500 text-white shadow'
                        : 'bg-gray-100 text-gray-600 hover:bg-orange-100'
                    }`}
                  >
                    {t}min
                  </button>
                ))}
                <button
                  onClick={() => setOutroAberto(true)}
                  className={`flex-1 min-w-[2.5rem] py-1.5 text-xs font-bold rounded-lg transition-all ${
                    outroAberto
                      ? 'bg-orange-500 text-white shadow'
                      : 'bg-gray-100 text-gray-600 hover:bg-orange-100'
                  }`}
                >
                  outro
                </button>
              </div>

              {outroAberto && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={240}
                    autoFocus
                    value={outroTexto}
                    onChange={(e) => {
                      setOutroTexto(e.target.value);
                      // Teto de 4h: acima disso não é preparo, é outro combinado
                      // — e um zero a mais digitado viraria "600 min" na tela do
                      // cliente. Piso de 5 pra não prometer o impossível.
                      const n = parseInt(e.target.value, 10);
                      if (!Number.isNaN(n)) setEstimatedTime(Math.max(5, Math.min(n, 240)));
                    }}
                    placeholder="90"
                    className="w-24 rounded-lg border border-orange-300 px-2 py-1.5 text-sm font-bold text-gray-800 outline-none focus:border-orange-500"
                  />
                  <span className="text-xs text-gray-500">
                    minutos {outroTexto && `(vale ${estimatedTime})`}
                  </span>
                </div>
              )}
              {estimatedTime > 60 && (
                <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-800">
                  Mais de 1 hora: o cliente vê esse tempo e o entregador pode
                  aceitar antes. Combine a retirada com ele pelo chat.
                </p>
              )}
              {ehDinheiro && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] leading-snug text-amber-900">
                  <p className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert size={14} />
                    Pedido em dinheiro — confira antes de aceitar
                  </p>
                  <p className="mt-1.5">
                    O cliente paga <strong>na entrega</strong>, direto para quem
                    leva. A Inksa não recebe nem segura esse valor, então aqui
                    não existe pagamento preso na plataforma para devolver se o
                    pedido for falso: conferir o endereço e o contato antes de
                    produzir é da loja.
                  </p>
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={cienteDinheiro}
                      onChange={(e) => setCienteDinheiro(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                    />
                    <span>Conferi o pedido e estou ciente</span>
                  </label>
                </div>
              )}
              <button
                onClick={() => onAcceptOrder ? run(onAcceptOrder, order.id, estimatedTime) : run(onUpdateStatus, order.id, 'accepted')}
                disabled={busy || (ehDinheiro && !cienteDinheiro)}
                title={ehDinheiro && !cienteDinheiro ? 'Marque a confirmação acima para aceitar' : undefined}
                className="w-full px-4 py-3 text-sm font-bold text-white bg-green-600 rounded-xl shadow hover:bg-green-700 active:scale-95 transition-all flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <CheckCircle size={18} />
                {busy ? 'Processando...' : `Aceitar pedido (${estimatedTime}min)`}
              </button>
              {order.status !== 'Concluído' && order.status !== 'Cancelado' && (
                <button
                  onClick={() => run(onUpdateStatus, order.id, 'cancelled')}
                  disabled={busy}
                  className="w-full px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors border border-red-100 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  Recusar pedido
                </button>
              )}
            </div>
          ) : order.status === 'Preparando' ? (
            /* Big orange "ready" button */
            <div className="flex flex-col gap-2">
              <button
                onClick={() => run(onUpdateStatus, order.id, 'ready')}
                disabled={busy}
                className="w-full px-4 py-3 text-sm font-bold text-white bg-orange-500 rounded-xl shadow hover:bg-orange-600 active:scale-95 transition-all flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy ? 'Processando...' : '📦 Marcar como pronto'}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              {mainAction && (
                <button
                  onClick={() => {
                    // ENTREGA PRÓPRIA: avisa ANTES de despachar que o
                    // fechamento exige o código do cliente. Sem isso o dono
                    // manda a moto, o motoboy entrega, e só na volta é que
                    // descobre que precisava ter pedido o código do pedido
                    // ao cliente — que já foi embora.
                    if (isOwnDelivery && mainAction.nextStatus === 'delivering') {
                      const ok = window.confirm(
                        'Antes de sair para entrega:\n\n' +
                        'Para FINALIZAR este pedido você vai precisar do CÓDIGO ' +
                        'DE ENTREGA que o cliente tem no app dele.\n\n' +
                        'Avise quem for entregar para pedir o código na porta.\n\n' +
                        'Pode despachar?'
                      );
                      if (!ok) return;
                    }
                    return mainAction.confirmDelivery
                      ? run(onConfirmDelivery, order)
                      : run(onUpdateStatus, order.id, mainAction.nextStatus);
                  }}
                  disabled={busy}
                  className="flex-1 px-3 py-2 text-xs font-medium text-white bg-indigo-600 rounded-md shadow-sm hover:bg-indigo-700 transition-colors min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {busy ? '...' : mainAction.text}
                </button>
              )}
              {order.status !== 'Concluído' && order.status !== 'Cancelado' && order.status !== 'Entregue' && !isEnRoute && (
                <button
                  onClick={() => run(onUpdateStatus, order.id, 'cancelled')}
                  disabled={busy}
                  className="px-3 py-2 text-xs font-medium text-white bg-red-600 rounded-md shadow-sm hover:bg-red-700 transition-colors min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  Cancelar
                </button>
              )}
            </div>
          )}

          {/* Só imprimir. O "Sumir daqui" saiu: fazia a mesma coisa que o
              Remover da coluna de concluídos e, no meio do fluxo, um toque sem
              querer fazia o pedido ativo desaparecer da tela do parceiro. */}
          {onPrint && (
            <div className="flex gap-2 pt-1 border-t border-gray-100 mt-1">
              <button
                onClick={() => onPrint(order)}
                className="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors min-h-[40px] border border-gray-200"
                title="Imprimir comanda"
              >
                <Printer size={13} /> Imprimir
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
