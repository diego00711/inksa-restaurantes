// src/utils/telefone.js
//
// Telefone do cliente para o painel do parceiro: como mostrar e como abrir
// no WhatsApp.
//
// Nasceu em 21/12/2026. O Burguer recanto recebeu 3 pedidos falsos para um
// endereço que não existia no bairro informado, mandou o motoboy, e a
// resposta do parceiro enquanto a moto rodava foi: "não tem contato de
// cliente". O campo existia no banco e já ia para o entregador e para o
// admin — só o painel da loja não recebia.
//
// ⚠️ O BANCO GUARDA O TELEFONE EM FORMATOS DIFERENTES. Convivem hoje o cru
// sem nada ("49XXXXXXXXX"), o mascarado ("(49)XXXXX-XXXX") e o que tem
// espaço sobrando no fim. Por isso tudo aqui começa jogando fora o que não é
// dígito, em vez de confiar na máscara de quem cadastrou.

/** Só os dígitos, sem máscara, espaço ou sinal. */
export const soDigitos = (valor) => String(valor ?? '').replace(/\D/g, '');

/**
 * (99) 99999-9999 para celular, (99) 9999-9999 para fixo.
 * O que não tiver 10 ou 11 dígitos volta como veio, aparado: mostrar o
 * original torto é melhor que esconder o número que a loja precisa ler.
 */
export function telefoneFormatado(valor) {
  const d = soDigitos(valor);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(valor ?? '').trim();
}

/**
 * Link do WhatsApp, ou null quando o número não serve — e aí quem chama não
 * desenha o botão, em vez de desenhar um que não abre nada.
 *
 * ⚠️ O 55 É SEMPRE ACRESCENTADO, nunca detectado. A tentação é pular o
 * código do país "se já começa com 55", e isso quebraria TODO número do Rio
 * Grande do Sul, onde 55 é o DDD: (55) 99999-9999 viraria o número 9999-9999
 * de algum outro lugar. Como só aceitamos 10 ou 11 dígitos — que é número
 * nacional sem país — prefixar sempre é o certo. Número já com país teria
 * 12 ou 13 dígitos e cai fora na checagem acima.
 */
export function linkWhatsApp(valor, mensagem) {
  const d = soDigitos(valor);
  if (d.length !== 10 && d.length !== 11) return null;
  const base = `https://wa.me/55${d}`;
  return mensagem ? `${base}?text=${encodeURIComponent(mensagem)}` : base;
}
