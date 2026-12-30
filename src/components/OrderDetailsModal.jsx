// src/components/OrderDetailsModal.jsx - VERSÃO CORRIGIDA

import React, { useState, useEffect } from 'react';
import { X, Printer, MessageCircle } from 'lucide-react';
import { orderService } from '../services/orderService';
import { useToast } from '../context/ToastContext.jsx';
import { printOrder, ehAplicativo, ENDERECO_WEB, abrirNoNavegador } from '../utils/orderPrint';
import { detalharOpcoes, precoBase } from '../utils/orderItems';
import { numeroPedido } from '../utils/pedidoNumero';
import { brl } from '../utils/dinheiro';
import { telefoneFormatado, linkWhatsApp } from '../utils/telefone';
import { OrderFinanceDetails } from './OrderFinanceDetails';

// O checkout do cliente grava a taxa de entrega como um ITEM do pedido, além de
// ter a linha "Taxa de Entrega" própria (delivery_fee) — mostrar os dois é
// redundante. Aqui a gente esconde só esse item da LISTA. Discriminador seguro:
// item de comida sempre tem menu_item_id; o de taxa não, e o título casa com
// "taxa de entrega"/"frete". Exige as duas condições pra nunca esconder comida.
const isDeliveryFeeItem = (item) => {
  const title = String(item?.title || item?.name || '').trim().toLowerCase();
  const semMenuItem = !item?.menu_item_id;
  return semMenuItem && (title === 'taxa de entrega' || title === 'frete');
};

// restaurantName vem de fora (da OrdersPage, que já tem o perfil carregado) só
// pra sair no cabeçalho da comanda — é o mesmo nome que o botão do card usa.
export function OrderDetailsModal({ order, onClose, restaurantName = '', entregaPropria = false }) {
  const [fullOrderDetails, setFullOrderDetails] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const { addToast } = useToast();

  useEffect(() => {
    const fetchDetails = async () => {
      if (!order || !order.id) {
        setIsLoading(false);
        setError("ID do pedido inválido.");
        return;
      }
      
      setIsLoading(true);
      setError(null);
      try {
        const details = await orderService.getOrderById(order.id);
        setFullOrderDetails(details);
      } catch (err) {
        console.error("Erro ao buscar detalhes do pedido:", err);
        const errorMessage = err.message || "Não foi possível carregar os detalhes do pedido.";
        setError(errorMessage);
        addToast('error', errorMessage);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDetails();
  }, [order, addToast]);

  // ✅ Função auxiliar para formatar valores de forma segura

  const getStatusClass = (status) => {
    switch (status) {
      case 'Pendente': return 'bg-yellow-100 text-yellow-800';
      case 'Aceito': return 'bg-blue-100 text-blue-800';
      case 'Preparando': return 'bg-orange-100 text-orange-800';
      case 'Pronto': return 'bg-purple-100 text-purple-800';
      case 'Aguardando Retirada': return 'bg-pink-100 text-pink-800';
      case 'accepted_by_delivery': return 'bg-pink-100 text-pink-800';
      case 'Saiu para Entrega': return 'bg-orange-100 text-orange-800';
      case 'delivering': return 'bg-orange-100 text-orange-800';
      case 'Entregue': return 'bg-green-100 text-green-800';
      case 'delivered': return 'bg-green-100 text-green-800';
      case 'Concluído': return 'bg-green-100 text-green-800';
      case 'Cancelado': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // UMA implementação de comanda, em utils/orderPrint.js.
  //
  // Este arquivo tinha a sua própria, e as duas geravam papéis diferentes: a
  // daqui somava o adicional no preço do item, não imprimia a escolha e nem o
  // nome da loja trazia. Duas rotinas de impressão divergem — a pergunta não é
  // se, é qual muda primeiro. Então a segunda foi apagada, não corrigida.
  const handlePrint = () => {
    const alvo = fullOrderDetails || order;
    if (!alvo) return;
    // NO APP, NEM TENTA IMPRIMIR — LEVA PRO NAVEGADOR.
    //
    // A WebView do Android não implementa impressão. Antes a tela tentava
    // assim mesmo, não acontecia nada, e vinha um aviso azul pedindo pra
    // pessoa abrir o navegador e digitar o endereço. Em 13/09/2026 a parceira
    // leu esse aviso como erro do sistema — e a leitura dela estava certa.
    if (ehAplicativo()) {
      const foi = abrirNoNavegador();
      addToast('info', foi
        ? 'Abrindo o navegador para imprimir. Entre com o mesmo e-mail e senha.'
        : `Imprima pelo navegador: ${ENDERECO_WEB}`);
      return;
    }
    // O TERCEIRO ARGUMENTO NÃO É OPCIONAL NA PRÁTICA. Sem ele, printOrder
    // assume entrega da Inksa e imprime o bloco "CÓDIGO DE RETIRADA — informe
    // ao entregador, ele digita no app dele" — numa loja de entrega própria,
    // onde entregador da Inksa não existe. É exatamente o erro que 07/10/2026
    // corrigiu em OrdersPage e que sobreviveu aqui, porque este caminho de
    // impressão (botão dentro do modal de detalhes) foi esquecido.
    const ok = printOrder(alvo, restaurantName, entregaPropria);
    if (!ok) addToast('error', 'Nao foi possivel abrir a impressao.');
  };

  const modalBackdropStyle = {
    position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0.6)', display: 'flex',
    justifyContent: 'center', alignItems: 'center', zIndex: 2000,
  };

  return (
    <div style={modalBackdropStyle} onClick={onClose}>
      <div className="bg-white p-4 sm:p-8 rounded-lg shadow-xl w-full max-w-2xl relative max-h-[90vh] overflow-y-auto mx-4" onClick={e => e.stopPropagation()}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-500 hover:text-gray-800 transition-colors p-2 min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          <X size={24} />
        </button>

        <h2 className="text-xl sm:text-2xl font-bold text-gray-800 mb-6">
          Detalhes do Pedido {numeroPedido(order)}
        </h2>

        {isLoading ? (
          <p className="text-center text-gray-600 py-8">Carregando detalhes...</p>
        ) : error ? (
          <div className="text-center py-8">
            <p className="text-red-500 mb-2">❌ {error}</p>
            <button 
              onClick={onClose}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded-md text-sm font-medium"
            >
              Fechar
            </button>
          </div>
        ) : fullOrderDetails ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <p className="text-lg font-semibold text-gray-700">Status:</p>
              <span className={`px-3 py-1 text-sm font-semibold rounded-full ${getStatusClass(fullOrderDetails.status)}`}>
                {fullOrderDetails.status}
              </span>
            </div>

            <div className="border-b pb-2">
              <p className="text-lg font-semibold text-gray-700 mb-1">Cliente:</p>
              <p className="text-gray-600">
                {fullOrderDetails.client_name ||
                  (fullOrderDetails.client_first_name && fullOrderDetails.client_last_name
                    ? `${fullOrderDetails.client_first_name} ${fullOrderDetails.client_last_name}`
                    : fullOrderDetails.client_first_name || 'Nome não disponível')}
              </p>

              {/* Mesmo contato do card, repetido aqui porque é desta tela que
                  a loja trata o pedido com problema — ver utils/telefone.js. */}
              {fullOrderDetails.client_phone ? (
                <p className="mt-1 flex items-center gap-2 flex-wrap text-gray-600">
                  <a
                    href={`tel:${fullOrderDetails.client_phone}`}
                    className="tabular-nums hover:underline"
                  >
                    {telefoneFormatado(fullOrderDetails.client_phone)}
                  </a>
                  {linkWhatsApp(fullOrderDetails.client_phone) && (
                    <a
                      href={linkWhatsApp(
                        fullOrderDetails.client_phone,
                        `Olá! Aqui é sobre o seu pedido ${numeroPedido(fullOrderDetails)} no Inksa Delivery.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle size={14} />
                      Falar no WhatsApp
                    </a>
                  )}
                </p>
              ) : (
                <p className="mt-1 text-sm text-amber-700">Sem telefone no cadastro</p>
              )}
            </div>

            <div className="border-b pb-2">
              <p className="text-lg font-semibold text-gray-700 mb-1">Endereço de Entrega:</p>
              <p className="text-gray-600">
                {typeof fullOrderDetails.delivery_address === 'string' 
                  ? fullOrderDetails.delivery_address 
                  : fullOrderDetails.delivery_address?.street || 'Não informado'}
              </p>
            </div>

            {fullOrderDetails.notes && (
              <div className="border-b pb-2">
                <p className="text-lg font-semibold text-gray-700 mb-1">Observações do Cliente:</p>
                <p className="text-gray-600 italic">{fullOrderDetails.notes}</p>
              </div>
            )}

            <div>
              <h3 className="text-lg font-semibold text-gray-700 mb-2">Itens do Pedido:</h3>
              <ul className="space-y-2">
                {(() => {
                  // Esconde o item de taxa de entrega (já tem linha própria).
                  const visibleItems = (fullOrderDetails.items || []).filter(i => !isDeliveryFeeItem(i));
                  return visibleItems.length > 0 ? (
                    visibleItems.map((item, index) => (
                      (() => {
                        // Mesma conta da comanda: vem de utils/orderItems, e
                        // não repetida aqui. Duas contas de dinheiro em dois
                        // arquivos divergem — é só questão de qual muda antes.
                        const escolhas = detalharOpcoes(item);
                        const base = escolhas.length ? precoBase(item) : (item.unit_price ?? item.price);
                        const qtd = item.quantity || 1;
                        return (
                          <li key={index} className="text-gray-700 py-2 border-b border-gray-100">
                            <div className="flex justify-between items-start">
                              {/* itens gravados pelo app cliente usam title/unit_price;
                                  mantém name/price como fallback pra formatos antigos */}
                              <span className="flex-1">
                                <span className="font-medium">{qtd}x</span> {item.title || item.name || 'Item sem nome'}
                              </span>
                              <span className="font-medium">{brl(base)}</span>
                            </div>
                            {/* Cada escolha na sua linha, com o que somou. Sem
                                isso o parceiro vê 52,50 e não sabe quanto foi
                                da pizza e quanto foi do adicional. */}
                            {escolhas.map((o, k) => (
                              <div key={k} className="flex justify-between items-start pl-4 text-sm text-gray-500">
                                <span>+ {o.qtd > 1 ? `${o.qtd}x ` : ''}{o.nome}</span>
                                <span>{o.valor > 0 ? brl(o.valor) : ''}</span>
                              </div>
                            ))}
                          </li>
                        );
                      })()
                    ))
                  ) : (
                    <li className="text-gray-500 py-4 text-center">Nenhum item listado neste pedido.</li>
                  );
                })()}
              </ul>
            </div>

            {/* Subtotal e Taxas */}
            {fullOrderDetails.total_amount_items && (
              <div className="pt-2 space-y-1">
                <div className="flex justify-between text-gray-700">
                  <span>Subtotal dos Itens:</span>
                  <span>{brl(fullOrderDetails.total_amount_items)}</span>
                </div>
                {fullOrderDetails.delivery_fee && (
                  <div className="flex justify-between text-gray-700">
                    <span>Taxa de Entrega:</span>
                    <span>{brl(fullOrderDetails.delivery_fee)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Total */}
            <div className="text-right pt-4 border-t-2 border-gray-300">
              <p className="text-xl font-bold text-gray-900">
                Total do Pedido: {brl(fullOrderDetails.total_amount)}
              </p>
            </div>

            {/* EXTRATO: quando, quem entregou, o rateio, o repasse (data,
                chave e comprovante) e a ocorrência. Fica DEPOIS do total
                porque a parte de cima é comanda — o cozinheiro usa aquilo. */}
            <OrderFinanceDetails order={fullOrderDetails} />

            {/* Ações: imprimir comanda (térmica 80mm) + fechar */}
            <div className="pt-4 flex flex-col sm:flex-row gap-3">
              <button
                onClick={handlePrint}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 font-medium rounded-lg transition-colors min-h-[44px]"
              >
                <Printer size={18} /> Imprimir comanda
              </button>
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-medium rounded-lg transition-colors min-h-[44px]"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <p className="text-center text-gray-600 py-8">Detalhes do pedido não disponíveis.</p>
        )}
      </div>
    </div>
  );
}
