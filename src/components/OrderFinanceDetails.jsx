// src/components/OrderFinanceDetails.jsx
//
// EXTRATO DE UM PEDIDO, do ponto de vista do parceiro.
//
// Existe porque o Financeiro mostrava só totais ("A Receber: R$ X") e o
// parceiro não tinha como conferir de onde o número saiu. Extrato que não
// fecha vira desconfiança, e desconfiança com dinheiro não volta atrás.
//
// Todos os campos vêm do GET /api/orders/<id>, que o modal já chamava. O
// backend é quem decide o que mandar: a loja recebe o repasse DELA (nunca o do
// entregador) e só a própria chave PIX.

import React from 'react';
import {
  Calendar, Bike, Wallet, AlertTriangle, CheckCircle2,
  Clock, Store, CreditCard, Hash,
} from 'lucide-react';
import { brl } from '../utils/dinheiro';

// Data por extenso e curta: "09/12/2026 às 17:57".
// Intl com timeZone explícito — sem isso, um servidor em UTC mostra o pedido
// das 21h como sendo do dia seguinte.
function dataHora(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  if (isNaN(d.getTime())) return null;
  const data = d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const hora = d.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit',
  });
  return `${data} às ${hora}`;
}

function num(v) {
  const n = parseFloat(v);
  return isFinite(n) ? n : 0;
}

// Chave PIX inteira é dado sensível pra deixar na tela de um tablet no balcão.
// Mostra as pontas, o bastante pro dono reconhecer a própria chave.
function mascararChave(chave) {
  const s = String(chave || '').trim();
  if (!s) return null;
  if (s.length <= 6) return s;
  return `${s.slice(0, 3)}•••${s.slice(-4)}`;
}

const STATUS_REPASSE = {
  paid:              { texto: 'Pago',                 classe: 'bg-green-100 text-green-800' },
  pending_transfer:  { texto: 'Aguardando envio',     classe: 'bg-amber-100 text-amber-800' },
  pending:           { texto: 'Aguardando',           classe: 'bg-amber-100 text-amber-800' },
  processing:        { texto: 'Em processamento',     classe: 'bg-blue-100 text-blue-800' },
  failed:            { texto: 'Falhou',               classe: 'bg-red-100 text-red-800' },
  cancelled:         { texto: 'Cancelado',            classe: 'bg-gray-200 text-gray-700' },
};

const FORMA_PAGAMENTO = {
  cash: 'Dinheiro na entrega',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  pix: 'PIX',
};

function Linha({ rotulo, valor, forte = false, negativo = false, dica = null }) {
  if (valor === null || valor === undefined || valor === '') return null;
  return (
    <div className="flex justify-between items-baseline gap-4 py-1">
      <span className={`text-sm ${forte ? 'font-semibold text-gray-800' : 'text-gray-600'}`}>
        {rotulo}
        {dica && <span className="block text-xs text-gray-400 font-normal">{dica}</span>}
      </span>
      <span className={`text-sm tabular-nums whitespace-nowrap ${
        forte ? 'font-bold text-gray-900' : negativo ? 'text-red-600' : 'text-gray-800'
      }`}>
        {valor}
      </span>
    </div>
  );
}

function Secao({ icone: Icone, titulo, children, destaque = false }) {
  return (
    <div className={`rounded-lg border p-3 ${destaque ? 'border-indigo-200 bg-indigo-50/40' : 'border-gray-200 bg-gray-50/60'}`}>
      <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-700 mb-2">
        <Icone size={16} className="shrink-0" /> {titulo}
      </h4>
      {children}
    </div>
  );
}

export function OrderFinanceDetails({ order }) {
  if (!order) return null;

  const itens = num(order.total_amount_items ?? (num(order.total_amount) - num(order.delivery_fee)));
  const comissao = num(order.comissao_plataforma);
  const descontoParceiro = num(order.desconto_parceiro);
  const liquido = order.valor_repassado_restaurante;

  const repasseStatus = order.payout_status || null;
  const infoStatus = STATUS_REPASSE[repasseStatus] || null;
  const pagoEm = dataHora(order.payout_paid_at);
  const chave = mascararChave(order.restaurant_pix_key);

  const temEntregador = Boolean(order.courier_first_name);
  const entregaPropria = order.delivery_type === 'own';

  const temOcorrencia = Boolean(order.incident_reason || order.incident_notes || order.incident_photo_url);

  return (
    <div className="space-y-3 pt-4 border-t-2 border-gray-300">
      <h3 className="text-lg font-semibold text-gray-800">Extrato deste pedido</h3>

      {/* ---------- QUANDO ---------- */}
      <Secao icone={Calendar} titulo="Quando">
        <Linha rotulo="Pedido feito" valor={dataHora(order.created_at)} />
        <Linha rotulo="Aceito pela loja" valor={dataHora(order.accepted_at)} />
        <Linha rotulo="Entregue" valor={dataHora(order.completed_at)} />
        {num(order.delivery_distance_km) > 0 && (
          <Linha
            rotulo="Distância"
            valor={`${num(order.delivery_distance_km).toFixed(2).replace('.', ',')} km`}
          />
        )}
      </Secao>

      {/* ---------- QUEM ENTREGOU ---------- */}
      <Secao icone={temEntregador ? Bike : Store} titulo="Quem entregou">
        {temEntregador ? (
          <>
            <Linha
              rotulo="Entregador"
              valor={`${order.courier_first_name}${order.courier_last_name ? ' ' + order.courier_last_name : ''}`}
            />
            <Linha rotulo="Veículo" valor={order.courier_vehicle} />
            <Linha rotulo="Placa" valor={order.courier_plate} />
          </>
        ) : entregaPropria ? (
          <p className="text-sm text-gray-600">Entrega própria — quem levou foi a sua equipe.</p>
        ) : (
          <p className="text-sm text-gray-500">Nenhum entregador registrado neste pedido.</p>
        )}
      </Secao>

      {/* ---------- O DINHEIRO ---------- */}
      <Secao icone={Wallet} titulo="O que você recebe" destaque>
        <Linha rotulo="Itens do pedido" valor={brl(itens)} />
        {descontoParceiro > 0 && (
          <Linha
            rotulo="Desconto do seu cupom"
            valor={`− ${brl(descontoParceiro)}`}
            negativo
            dica="Cupom criado pela sua loja sai do seu repasse"
          />
        )}
        <Linha
          rotulo="Comissão da plataforma"
          valor={comissao > 0 ? `− ${brl(comissao)}` : brl(0)}
          negativo={comissao > 0}
          dica={comissao === 0 ? 'Zero na sua categoria atual' : null}
        />
        {num(order.delivery_fee) > 0 && (
          <Linha
            rotulo="Taxa de entrega"
            valor={entregaPropria ? brl(order.delivery_fee) : 'vai para o entregador'}
            dica={entregaPropria ? 'Entrega própria: o frete é seu' : null}
          />
        )}
        {liquido !== null && liquido !== undefined && (
          <div className="mt-2 pt-2 border-t border-indigo-200">
            <Linha rotulo="Seu valor líquido" valor={brl(liquido)} forte />
          </div>
        )}
        <div className="mt-2 pt-2 border-t border-gray-200">
          <Linha
            rotulo="Cliente pagou"
            valor={brl(order.total_amount)}
            dica={FORMA_PAGAMENTO[order.payment_method] || order.payment_method}
          />
        </div>
      </Secao>

      {/* ---------- O REPASSE ---------- */}
      <Secao icone={CreditCard} titulo="O repasse">
        {repasseStatus ? (
          <>
            <div className="flex justify-between items-center py-1">
              <span className="text-sm text-gray-600">Situação</span>
              <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${infoStatus?.classe || 'bg-gray-200 text-gray-700'}`}>
                {infoStatus?.texto || repasseStatus}
              </span>
            </div>
            <Linha rotulo="Valor repassado" valor={brl(order.payout_net)} forte />
            {num(order.payout_cash_debt_deducted) > 0 && (
              <Linha
                rotulo="Descontado de dívida em dinheiro"
                valor={`− ${brl(order.payout_cash_debt_deducted)}`}
                negativo
              />
            )}
            <Linha rotulo="Pago em" valor={pagoEm} />
            <Linha rotulo="Forma" valor={order.payout_method ? String(order.payout_method).toUpperCase() : null} />
            {chave && (
              <Linha
                rotulo="Para a chave"
                valor={`${order.restaurant_pix_key_type || 'PIX'} ${chave}`}
                dica="Chave cadastrada hoje na sua loja"
              />
            )}
            {order.payout_ref && (
              <div className="flex justify-between items-baseline gap-4 py-1">
                <span className="text-sm text-gray-600 flex items-center gap-1">
                  <Hash size={12} /> Comprovante
                </span>
                <span className="text-xs text-gray-500 font-mono break-all text-right">
                  {order.payout_ref}
                </span>
              </div>
            )}
            {!pagoEm && (
              <p className="mt-2 flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded px-2 py-1.5">
                <Clock size={14} className="shrink-0 mt-0.5" />
                O valor já está reservado para você. Sai no próximo ciclo de pagamento.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-500">
            Ainda não entrou em nenhum repasse. Pedidos entregues entram no ciclo seguinte.
          </p>
        )}
      </Secao>

      {/* ---------- OCORRÊNCIA ---------- */}
      <Secao icone={temOcorrencia ? AlertTriangle : CheckCircle2} titulo="Ocorrência">
        {temOcorrencia ? (
          <div className="space-y-2">
            <Linha rotulo="Motivo" valor={order.incident_reason} forte />
            <Linha rotulo="Registrada em" valor={dataHora(order.incident_created_at)} />
            {order.incident_notes && (
              <div className="py-1">
                <p className="text-sm text-gray-600 mb-1">Descrição</p>
                <p className="text-sm text-gray-800 italic bg-white border border-gray-200 rounded px-2 py-1.5">
                  {order.incident_notes}
                </p>
              </div>
            )}
            {order.incident_photo_url && (
              <div className="py-1">
                <p className="text-sm text-gray-600 mb-1">Foto</p>
                <a href={order.incident_photo_url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={order.incident_photo_url}
                    alt="Foto da ocorrência"
                    className="max-h-56 w-auto rounded border border-gray-200 object-contain"
                    loading="lazy"
                  />
                </a>
              </div>
            )}
            <Linha rotulo="Responsabilidade" valor={order.incident_fault} />
            <Linha rotulo="Desfecho" valor={order.incident_outcome || order.incident_resolution} forte />
            <Linha rotulo="Resolvida em" valor={dataHora(order.incident_resolved_at)} />
            {num(order.incident_refund_amount) > 0 && (
              <Linha
                rotulo="Estorno ao cliente"
                valor={brl(order.incident_refund_amount)}
                dica={order.incident_refund_status || null}
                negativo
              />
            )}
            {order.incident_auto_decided && (
              <p className="text-xs text-gray-500 pt-1">
                Desfecho decidido automaticamente pelas regras da plataforma.
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-600">Nenhuma ocorrência neste pedido.</p>
        )}
      </Secao>
    </div>
  );
}

export default OrderFinanceDetails;
