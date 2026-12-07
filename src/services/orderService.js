// inksa-restaurantes/src/services/orderService.js  ✅ PATCH

import api from './api';

// --- Aliases e normalização ---
const ALIASES_TO_INTERNAL = {
  // aliases antigos/variações
  ready_for_pickup: 'accepted_by_delivery',
  out_for_delivery: 'delivering',
  saiu_para_entrega: 'delivering',
  aguardando_retirada: 'accepted_by_delivery',
};

// Conjunto de status internos válidos (iguais aos do backend)
const INTERNAL_VALID = new Set([
  'awaiting_payment',
  'pending',
  'accepted',
  'preparing',
  'ready',
  'accepted_by_delivery',
  'delivering',
  'delivered',
  'cancelled',
  'archived',
]);

// Mapeamento de status PT → EN (para quando vier em PT)
const statusMappingPTtoEN = {
  'Aguardando Pagamento': 'awaiting_payment',
  'Pendente': 'pending',
  'Aceito': 'accepted',
  'Preparando': 'preparing',
  'Pronto': 'ready',
  'Aguardando Retirada': 'accepted_by_delivery',
  'Saiu para Entrega': 'delivering',
  'Entregue': 'delivered',
  'Cancelado': 'cancelled',
  'Arquivado': 'archived',
};

// Mapeamento EN → PT (para exibir)
const statusMappingENtoPT = {
  awaiting_payment: 'Aguardando Pagamento',
  pending: 'Pendente',
  accepted: 'Aceito',
  preparing: 'Preparando',
  ready: 'Pronto',
  accepted_by_delivery: 'Aguardando Retirada',
  delivering: 'Saiu para Entrega',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
  archived: 'Arquivado',
};

// Normaliza qualquer entrada (PT, EN ou alias) para o status interno aceito pelo backend
function normalizeToInternalStatus(anyStatus) {
  if (!anyStatus) return '';

  let s = String(anyStatus).trim();

  // 1) se veio em PT, converte
  if (statusMappingPTtoEN[s]) {
    s = statusMappingPTtoEN[s];
  }

  // 2) baixa para minúsculas para checar aliases
  const lower = s.toLowerCase();

  // 3) aplica alias se existir
  const aliased = ALIASES_TO_INTERNAL[lower] || lower;

  // 4) confere se é um status interno válido
  if (!INTERNAL_VALID.has(aliased)) {
    throw new Error(`Status inválido: ${anyStatus}`);
  }
  return aliased;
}

const translateOrderStatus = (order) => {
  if (order && order.status) {
    const pt = statusMappingENtoPT[order.status] || order.status;
    return { ...order, status: pt };
  }
  return order;
};

export const orderService = {
  // Ocorrências de entrega dos pedidos deste restaurante que precisam de ação
  // dele: decidir se quer a devolução, ou confirmar que o pedido voltou.
  async getMyIncidents() {
    try {
      const response = await api.get('/api/orders/incidents/restaurant');
      return response.data?.data || [];
    } catch (error) {
      console.error('Erro ao buscar ocorrências:', error);
      return [];
    }
  },

  // Restaurante decide se QUER a devolução (true) ou pode descartar (false).
  async decideIncidentReturn(orderId, wantReturn) {
    const response = await api.post(`/api/orders/${orderId}/incident/restaurant-decision`, { want_return: !!wantReturn });
    return response.data;
  },

  // A LOJA AVISA QUE O PEDIDO DELA ESTÁ PARADO ESPERANDO ALGUÉM BUSCAR.
  //
  // 07/12/2026, pedido #1037: o app do entregador que já tinha aceitado saiu
  // do ar. A dona da Me Mimei percebeu em 8 MINUTOS, escreveu no WhatsApp e
  // ligou duas vezes — e não tinha onde clicar. O pedido ficou 1h44 parado.
  // Quem está com a comida na mão vendo ela esfriar vê antes de qualquer
  // relógio do painel; faltava o fio entre ela e quem resolve.
  async sinalizarParado(orderId) {
    const response = await api.post(`/api/orders/${orderId}/parado`);
    return response.data;
  },

  // Restaurante confirma que recebeu a devolução, validando o código do entregador.
  async confirmIncidentReturn(orderId, returnCode) {
    const response = await api.post(`/api/orders/${orderId}/incident/confirm-return`, { return_code: returnCode });
    return response.data;
  },

  async getOrders(params) {
    try {
      const queryString = params ? `?${params.toString()}` : '';
      const response = await api.get(`/api/orders${queryString}`);
      const ordersArray = Array.isArray(response.data) ? response.data : [];
      return ordersArray.map(translateOrderStatus);
    } catch (error) {
      console.error('Erro ao buscar pedidos:', error);
      return [];
    }
  },

  async getOrderById(orderId) {
    try {
      const response = await api.get(`/api/orders/${orderId}`);
      // O backend responde { status: "success", data: {pedido} }. Sem
      // desembrulhar o .data, o modal lia o envelope (Status virava "success"
      // e cliente/itens/total ficavam vazios). ?? response.data é rede de
      // segurança caso algum endpoint devolva o pedido direto.
      const payload = response.data?.data ?? response.data;
      return translateOrderStatus(payload);
    } catch (error) {
      console.error(`Erro ao buscar pedido ${orderId}:`, error);
      throw error;
    }
  },

  async updateOrderStatus(orderId, newStatus, delivery_id = null) {
    try {
      // ✅ aceita PT, EN ou alias; sempre envia interno válido
      const statusForBackend = normalizeToInternalStatus(newStatus);

      const payload = {
        new_status: statusForBackend,
        // delivery_id é ignorado pelo backend neste endpoint, mas mantive se você usa em outro fluxo
        delivery_id: delivery_id ?? undefined,
      };

      const response = await api.put(`/api/orders/${orderId}/status`, payload, {
        headers: { 'Content-Type': 'application/json' },
      });

      return translateOrderStatus(response.data);
    } catch (error) {
      console.error(`Erro ao atualizar status: ${orderId}`, error);
      throw error;
    }
  },

  async acceptOrder(orderId, estimatedTime) {
    try {
      const response = await api.patch(`/api/orders/${orderId}/restaurant-accept`, {
        estimated_time: estimatedTime,
      }, {
        headers: { 'Content-Type': 'application/json' },
      });
      return translateOrderStatus(response.data);
    } catch (error) {
      console.error(`Erro ao aceitar pedido ${orderId}:`, error);
      throw error;
    }
  },

  async createOrder(orderData) {
    try {
      const response = await api.post('/api/orders', orderData);
      return translateOrderStatus(response.data);
    } catch (error) {
      console.error('Erro ao criar pedido:', error);
      throw error;
    }
  },

  async cancelOrder(orderId, reason) {
    try {
      const payload = { new_status: 'cancelled', cancellation_reason: reason };
      const response = await api.put(`/api/orders/${orderId}/status`, payload, {
        headers: { 'Content-Type': 'application/json' },
      });
      return translateOrderStatus(response.data);
    } catch (error) {
      console.error(`Erro ao cancelar pedido ${orderId}:`, error);
      throw error;
    }
  },

  async getOrderStats() {
    try {
      const response = await api.get('/api/orders/stats');
      return response.data;
    } catch (error) {
      console.error('Erro ao buscar estatísticas:', error);
      throw error;
    }
  },

  async updateDeliveryTime(orderId, estimatedTime) {
    try {
      const payload = { estimated_delivery_time: estimatedTime };
      const response = await api.put(`/api/orders/${orderId}/delivery-time`, payload, {
        headers: { 'Content-Type': 'application/json' },
      });
      return translateOrderStatus(response.data);
    } catch (error) {
      console.error('Erro ao atualizar tempo de entrega:', error);
      throw error;
    }
  },

  async getOrdersPendingReview(restaurantId, signal) {
    try {
      console.log('🔍 Buscando pedidos para restaurante avaliar...');
      // Endpoint PRÓPRIO do restaurante. Antes chamava /pending-client-review,
      // que é exclusivo de cliente (dava 403) — por isso nunca aparecia nada.
      const response = await api.get('/api/orders/pending-restaurant-review', { signal });
      const orders = Array.isArray(response.data) ? response.data : response;
      console.log(`✅ ${orders.length} pedidos pendentes encontrados`);
      return orders.map(translateOrderStatus);
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('❌ Erro ao buscar pedidos pendentes:', error);
      }
      throw error;
    }
  },
};

export default orderService;
