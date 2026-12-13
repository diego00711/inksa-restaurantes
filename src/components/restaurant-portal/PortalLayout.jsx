// Local: src/components/restaurant-portal/PortalLayout.jsx - VERSÃO CORRIGIDA

import React, { useState, useEffect } from 'react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import { RESTAURANT_API_URL, createAuthHeaders } from '../../services/api';
import { apiFetch } from '../../services/apiClient';
// ⚠️ Lightbulb entrou na lista de navegacao em 05/09/2026 SEM entrar aqui. O
// build passou, o deploy passou, e o app inteiro morria com "Lightbulb is not
// defined" — tela branca em TODA tela logada, porque este layout envolve todas.
// Icone novo na navegacao entra nesta linha NO MESMO COMMIT.
// ⚠️ `Gift` entrou JUNTO com o item "Meus números" do menu. Ícone usado sem
// constar NESTE import passa no build e apaga a tela de todo mundo logado —
// foi o que o Lightbulb fez aqui. (Gift e não Ticket: Ticket já é Cupons.)
import { ListOrdered, Utensils, Settings, LogOut, BarChart2, Tag, Trophy, Medal, Star, DollarSign, Menu, X, LifeBuoy, AlertTriangle, Ticket, Plug, Lightbulb, Calculator, Gift } from 'lucide-react';
import { authService } from '../../services/authService.js';
import { useProfile } from '../../context/ProfileContext';
import { useToast } from '../../context/ToastContext.jsx';
import { useNewOrderAlarm } from '../../hooks/useNewOrderAlarm.js';
import { useIdleLogout } from '../../hooks/useIdleLogout.js';
// ⚠️ Import na MESMA edição do uso — a regra do ícone Lightbulb (topo do arquivo).
import { useApareceNaVitrine } from '../../hooks/useApareceNaVitrine.js';
// ⚠️ Import na MESMA edição do uso — a regra deste arquivo.
import { useRifa } from '../../hooks/useRifa.js';
// ⚠️ Import na MESMA edição em que o uso entrou — a regra que este arquivo
// aprendeu do jeito difícil no dia do ícone Lightbulb (ver comentário no topo).
import { tempoInicial, buscarTempo } from '../../utils/tempoInatividade.js';
import { mensagemDeErro } from '../../utils/mensagemDeErro.js';
// ⚠️ Import na MESMA edição do uso — a regra do ícone Lightbulb (topo do
// arquivo) vale pra componente também, e aqui doeria igual: este layout
// envolve TODA tela logada, então um nome não importado apaga o painel inteiro.
import { FaixaDaCategoria } from './FaixaDaCategoria.jsx';

// O padrão de 1h mudou de casa: agora é PADRAO_MS em utils/tempoInatividade.js,
// junto da busca que o consome.

// Campos obrigatórios para o restaurante poder RECEBER pedidos.
// Sem o endereço completo (com coordenadas), o cálculo de frete falha.
const REQUIRED_FIELDS = [
  { key: 'restaurant_name', label: 'Nome do restaurante' },
  { key: 'address_street', label: 'Rua' },
  { key: 'address_city', label: 'Cidade' },
  { key: 'address_state', label: 'Estado (UF)' },
];

function getMissingFields(profile) {
  if (!profile) return REQUIRED_FIELDS.map((f) => f.label);
  const missing = REQUIRED_FIELDS
    .filter((f) => !String(profile[f.key] || '').trim())
    .map((f) => f.label);
  const hasCoords =
    profile.latitude != null && profile.longitude != null &&
    Number.isFinite(Number(profile.latitude)) && Number.isFinite(Number(profile.longitude));
  if (!hasCoords) missing.push('Localização no mapa (salve o endereço)');
  return missing;
}

// ─── POR QUE O MENU TEM GRUPOS ────────────────────────────────────────────
// Eram 14 itens numa lista corrida. Lista corrida obriga a LER tudo pra achar
// um — e o parceiro abre o painel com uma intenção só: despachar pedido, mexer
// no cardápio, conferir dinheiro, pedir ajuda ou configurar. Os grupos
// respondem a isso. A ORDEM é a da frequência de uso no dia a dia da loja, não
// a alfabética: Pedidos primeiro porque é a tela que ele abre todo dia.
// Mesmo padrão do painel admin (src/pages/AdminLayout.jsx).
const GRUPOS = ['Dia a dia', 'Dinheiro', 'Crescimento', 'Configuração', 'Ajuda'];

// Um item do menu.
//
// ⚠️ Fica AQUI FORA, em escopo de módulo, de propósito. Componente declarado
// dentro do PortalLayout é um TIPO NOVO a cada render: o React não reconhece o
// anterior, desmonta os 14 itens e monta 14 de novo — a cada volta do polling
// de perfil e a cada toque no botão de abrir/fechar a loja.
function ItemDoMenu({ item, ativo, onNavigate }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      onClick={onNavigate}
      aria-current={ativo ? 'page' : undefined}
      className={`group relative flex items-center gap-3 rounded-lg pl-4 pr-3 py-2 min-h-[44px] text-sm transition-colors ${
        ativo
          ? 'bg-orange-500/15 text-white font-semibold'
          : 'text-gray-300 hover:bg-white/5 hover:text-white'
      }`}
    >
      {/* Marcador do item ativo, na cor da marca. Barra na borda esquerda em
          vez de fundo inteiro: marca a posição sem apagar o ícone. */}
      <span
        className={`absolute left-0 top-1/2 -translate-y-1/2 h-6 w-1 rounded-r-full bg-orange-500 transition-opacity ${
          ativo ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <Icon className={`h-[18px] w-[18px] shrink-0 ${ativo ? 'text-orange-400' : 'text-gray-400 group-hover:text-gray-200'}`} />
      <span className="truncate">{item.name}</span>
    </Link>
  );
}

export function PortalLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, loading, updateProfileInContext, fetchProfile } = useProfile();
  const { addToast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const missingFields = loading ? [] : getMissingFields(profile);
  const cadastroIncompleto = missingFields.length > 0;

  // "O cliente me encontra?" — é outra pergunta que "estou aberto", e é a que
  // o parceiro precisa ver. `null` enquanto o cardápio não respondeu.
  const { aparece: apareceNaVitrine, faltas: faltasVitrine } = useApareceNaVitrine(profile);

  // Campanha de números: o item do menu só existe quando há campanha valendo.
  const { ligada: rifaLigada } = useRifa();

  // A conta do selo de fundador (data, dias restantes) saiu daqui: quem faz
  // isso agora é FaixaDaCategoria, a partir da taxa que o backend calcula. Era
  // o último lugar do front que decidia sozinho "este parceiro é fundador",
  // e decidir isso em dois lugares é como a tela e a fatura divergem.

  // Alarme de novo pedido em qualquer tela do painel (não só na tela Pedidos)
  useNewOrderAlarm(!loading);

  // Logoff automático por inatividade — tempo CONFIGURÁVEL no admin
  // (platform_settings.idle_logout_minutes; 0 = desligado). Busca 1x; enquanto
  // não responde, usa o padrão de 1h.
  const [idleMs, setIdleMs] = useState(tempoInicial);
  useEffect(() => {
    let alive = true;
    buscarTempo(RESTAURANT_API_URL).then((ms) => {
      if (alive && ms !== null) setIdleMs(ms);
    });
    return () => { alive = false; };
  }, []);
  useIdleLogout({
    timeoutMs: idleMs,
    enabled: idleMs > 0,
    onIdle: () => {
      try { addToast('info', 'Sessão encerrada por inatividade.'); } catch {}
      authService.logout(); // limpa sessão + redireciona pro login
    },
  });

  // FOLGA SEM SINAL — quanto tempo o painel pode ficar calado antes do backend
  // fechar a loja. O número vem do servidor (`store_stale_minutes` em
  // /api/public/app-config, que espelha MINUTOS_SEM_SINAL_PARA_FECHAR no
  // scheduler) justamente pra não existir um segundo número escrito aqui que
  // envelhece calado e passa a mentir pro parceiro.
  const [folgaMin, setFolgaMin] = useState(150);
  useEffect(() => {
    let vivo = true;
    fetch(`${RESTAURANT_API_URL}/api/public/app-config`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const m = Number(d?.store_stale_minutes);
        if (vivo && Number.isFinite(m) && m > 0) setFolgaMin(m);
      })
      .catch(() => { /* fica o padrão; o aviso é informativo, não bloqueia nada */ });
    return () => { vivo = false; };
  }, []);

  // 150 -> "2h30", 120 -> "2h", 45 -> "45 minutos".
  const textoFolga = (() => {
    const h = Math.floor(folgaMin / 60);
    const m = folgaMin % 60;
    if (h === 0) return `${m} minutos`;
    if (m === 0) return `${h}h`;
    return `${h}h${String(m).padStart(2, '0')}`;
  })();

  // Heartbeat: sinal de vida a cada 4 min enquanto o painel estiver aberto.
  // Sem sinal pela folga acima (token expirado, app fechado, tela do tablet
  // apagada), o backend fecha a loja pro cliente nao pedir em loja ausente.
  useEffect(() => {
    const ping = () => {
      apiFetch(`${RESTAURANT_API_URL}/api/restaurant/heartbeat`, {
        method: 'POST',
        headers: createAuthHeaders(),
      }).catch(() => {});
    };
    ping();
    const id = setInterval(ping, 4 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const navItems = [
    { name: 'Pedidos', icon: ListOrdered, path: '/pedidos', grupo: 'Dia a dia' },
    { name: 'Cardápio', icon: Utensils, path: '/cardapio', grupo: 'Dia a dia' },
    { name: 'Analytics', icon: BarChart2, path: '/analytics', grupo: 'Crescimento' },
    { name: 'Avaliações', icon: Star, path: '/avaliacoes', grupo: 'Crescimento' },
    { name: 'Clube Inksa', icon: Trophy, path: '/clube', grupo: 'Crescimento' },
    // Só entra no menu quando há campanha valendo — quem decide é o servidor.
    // Item apontando pra promoção encerrada é pior que não ter item.
    ...(rifaLigada ? [{ name: 'Meus números', icon: Gift, path: '/numeros', grupo: 'Crescimento' }] : []),
    { name: 'Cupons', icon: Ticket, path: '/cupons', grupo: 'Crescimento' },
    { name: 'Financeiro', icon: DollarSign, path: '/financeiro', grupo: 'Dinheiro' },
    { name: 'Integração', icon: Plug, path: '/integracao', grupo: 'Configuração' },
    { name: 'Suporte', icon: LifeBuoy, path: '/suporte', grupo: 'Ajuda' },
    // Porta separada da do suporte de proposito: quem tem uma ideia nao se
    // ve "abrindo um chamado". Mesmo destino, convite diferente.
    { name: 'Sugestões', icon: Lightbulb, path: '/suporte?sugestao=1', grupo: 'Ajuda' },
    // Antes de Configurações de propósito: é conteúdo que o parceiro precisa
    // ANTES de cadastrar o primeiro item, não depois de errar o preço.
    { name: 'Meu Preço', icon: Calculator, path: '/precificacao', grupo: 'Dinheiro' },
    { name: 'Configurações', icon: Settings, path: '/configuracoes', grupo: 'Configuração' },
    { name: 'Categorias', icon: Tag, path: '/categorias', grupo: 'Dia a dia' },
  ];

  // Qual item está aceso.
  //
  // O `location.pathname.startsWith(item.path)` que estava aqui tinha dois
  // defeitos: "Sugestões" (/suporte?sugestao=1) NUNCA acendia, porque query
  // string não entra no pathname; e, se acendesse, acenderia junto com
  // "Suporte", que começa com o mesmo caminho. Dois itens do menu acesos ao
  // mesmo tempo é pior que nenhum — o parceiro deixa de confiar no marcador.
  const ehAtivo = (path) => {
    const [base, query] = path.split('?');
    if (!location.pathname.startsWith(base)) return false;
    // Só precisa desempatar quando DOIS itens dividem o mesmo caminho.
    const temIrmaoComQuery = navItems.some((i) => i.path.startsWith(base + '?'));
    if (!temIrmaoComQuery) return true;
    return query ? location.search.includes(query) : !location.search;
  };

  // ✅ HANDLELOGOUT CORRIGIDO - AGORA É ASSÍNCRONO E CHAMA O BACKEND!
  const handleLogout = async () => {
    try {
      addToast('info', 'Saindo...');
      await authService.logout(); // Agora aguarda a chamada ao backend
      // O authService.logout() já faz o redirecionamento
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
      addToast('error', 'Erro ao sair. Redirecionando...');
      // Força redirecionamento mesmo com erro
      window.location.href = '/login';
    }
  };

  const handleToggleIsOpen = async () => {
    if (loading || !profile) return;
    const newIsOpenStatus = !profile.is_open;
    // Bloqueia FICAR ABERTO se o cadastro estiver incompleto (previne o bug do frete em produção)
    if (newIsOpenStatus && cadastroIncompleto) {
      // O perfil em memória pode estar desatualizado (ex.: coordenadas recém-geocodificadas
      // no servidor). Busca a versão fresca antes de decidir bloquear.
      let fresh = null;
      try { fresh = typeof fetchProfile === 'function' ? await fetchProfile() : null; } catch {}
      const freshMissing = getMissingFields(fresh || profile);
      if (freshMissing.length > 0) {
        addToast('error', `Complete seu cadastro para abrir. Falta: ${freshMissing.join(', ')}.`);
        navigate('/configuracoes');
        return;
      }
    }
    try {
      addToast('info', `A atualizar status para ${newIsOpenStatus ? 'Aberto' : 'Fechado'}...`);
      const updatedProfileResponse = await authService.updateProfile({ is_open: newIsOpenStatus });
      if (updatedProfileResponse?.data) {
        updateProfileInContext(updatedProfileResponse.data);
      }
      addToast('success', `Restaurante agora está ${newIsOpenStatus ? 'Aberto' : 'Fechado'}!`);
      // ⚠️ O parceiro precisa SABER que abrir não basta: o painel tem que ficar
      // de pé. Quem fecha a loja sozinha é o backend, quando o painel para de
      // dar sinal — e isso acontecia sem ninguém entender por quê, porque com a
      // tela do tablet apagada o navegador estrangula o timer do heartbeat.
      if (newIsOpenStatus) {
        addToast(
          'info',
          `Deixe este painel aberto. Se ele ficar ${textoFolga} sem dar sinal, a loja fecha sozinha.`,
        );
      }
    } catch (error) {
      console.error("Erro ao alternar status 'is_open':", error);
      addToast('error', mensagemDeErro(error, "Falha ao atualizar status do restaurante."));
    }
  };

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="flex min-h-screen bg-orange-50 font-sans">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black bg-opacity-50 sm:hidden"
          onClick={closeSidebar}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed sm:static inset-y-0 left-0 z-30 w-64 bg-gray-900 text-white flex flex-col p-4 shadow-lg transform transition-transform duration-200 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} sm:translate-x-0 max-h-screen`} style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
        {/* Marca do produto no topo da barra. Ela morava só no cabeçalho
            laranja, que agora é sm:hidden — sem isto o painel ficaria sem
            nenhuma marca Inksa no desktop. Ordem proposital: produto em cima,
            conta do parceiro embaixo. */}
        <div className="hidden sm:flex items-center justify-between px-2 pb-3 mb-3 border-b border-white/10">
          <img src="/inksa-marca-branca.png" alt="Inksa" className="h-6 w-auto" />
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">Parceiro</span>
        </div>

        <div className="flex items-center gap-3 mb-6 p-2 border-b border-white/10 pb-4">
          <Link to="/pedidos" className="flex items-center gap-3 w-full" onClick={closeSidebar}>
            {loading ? (
              <div className="h-10 w-10 bg-gray-700 rounded-full animate-pulse"></div>
            ) : profile?.logo_url ? (
              <img src={profile.logo_url} alt="Logo da loja" className="h-10 w-10 rounded-full object-cover" />
            ) : (
              <div className="h-10 w-10 bg-primary rounded-full flex items-center justify-center font-bold text-white">
                {profile?.restaurant_name?.charAt(0).toUpperCase() || '?'}
              </div>
            )}
            <span className="font-semibold text-lg truncate">
              {loading ? 'Carregando...' : (profile?.restaurant_name || 'Restaurante')}
            </span>
          </Link>
        </div>

        <div className="flex items-center justify-between px-4 py-2 mb-4 bg-gray-800 rounded-lg shadow-inner">
            <span className="text-gray-300 font-medium text-sm">Status:</span>
            {loading ? (
                <span className="text-gray-400 text-sm">Carregando...</span>
            ) : (
                <label className="relative inline-flex items-center cursor-pointer">
                    <input
                        type="checkbox"
                        value=""
                        className="sr-only peer"
                        checked={profile?.is_open || false}
                        onChange={handleToggleIsOpen}
                        disabled={loading}
                    />
                    <div className="w-11 h-6 bg-gray-600 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:border-gray-300 after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
                    {/* "Aberto" responde se o balcão está atendendo — NÃO se o
                        cliente encontra a loja. Quando a vitrine está
                        escondendo, é isso que o dono precisa ler aqui, senão
                        ele fica esperando pedido que nunca vem. */}
                    <span className="ml-3 text-sm font-medium text-gray-300">
                        {profile?.is_open
                          ? (apareceNaVitrine === false ? 'Aberto, mas oculto' : 'Aberto')
                          : 'Fechado'}
                    </span>
                </label>
            )}
        </div>

        {/* Lembrete quieto, só enquanto a loja está aberta: o toast de abrir
            desaparece, e quem só recarregou o painel nunca o viu. */}
        {!loading && profile?.is_open && (
          <p className="-mt-3 mb-4 px-4 text-[11px] leading-snug text-gray-400">
            Deixe o painel aberto — {textoFolga} sem sinal e a loja fecha sozinha.
          </p>
        )}

        {/* Nav rolável e AGRUPADA: em telas baixas os itens do fim continuam
            acessíveis, e o parceiro acha pelo grupo em vez de ler os 14. */}
        <nav className="flex-1 overflow-y-auto min-h-0 pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/15 hover:[&::-webkit-scrollbar-thumb]:bg-white/25">
          {GRUPOS.map((grupo) => {
            const itens = navItems.filter((i) => i.grupo === grupo);
            if (itens.length === 0) return null;
            return (
              <div key={grupo} className="mb-4 last:mb-0">
                <p className="px-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-500">
                  {grupo}
                </p>
                <div className="space-y-0.5">
                  {itens.map((item) => (
                    <ItemDoMenu
                      key={item.name}
                      item={item}
                      ativo={ehAtivo(item.path)}
                      onNavigate={closeSidebar}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          {/* Rede de seguranca: item novo que entre em navItems sem `grupo`
              (ou com um grupo fora da lista GRUPOS) apareceria em lugar
              NENHUM — some do menu sem erro, sem aviso, sem quebrar o build.
              E a tela continua existindo na rota, so que inalcancavel. Aqui
              ele cai visivelmente em "Outros", que e feio de proposito: da pra
              ver que faltou classificar. */}
          {(() => {
            const orfaos = navItems.filter((i) => !GRUPOS.includes(i.grupo));
            if (orfaos.length === 0) return null;
            return (
              <div className="mb-4 last:mb-0">
                <p className="px-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-500">
                  Outros
                </p>
                <div className="space-y-0.5">
                  {orfaos.map((item) => (
                    <ItemDoMenu
                      key={item.name}
                      item={item}
                      ativo={ehAtivo(item.path)}
                      onNavigate={closeSidebar}
                    />
                  ))}
                </div>
              </div>
            );
          })()}
        </nav>

        <div className="mt-auto pt-4 border-t border-white/10">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 pl-4 pr-3 py-2 rounded-lg text-sm text-gray-400 hover:bg-red-600 hover:text-white transition-colors min-h-[44px]"
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Conteúdo principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* sm:hidden — no DESKTOP esta faixa não carregava nada de novo:
            hambúrguer e crachá de status já eram sm:hidden, o título da página
            se repetia no H1 logo abaixo e o "Bem-vindo, <loja>!" se repetia no
            topo da barra lateral. Sobrava uma tarja laranja saturada
            atravessando a tela com informação duplicada. A marca Inksa, única
            coisa exclusiva dela, subiu pro topo da barra lateral. No CELULAR a
            faixa continua inteira: lá ela é a única forma de abrir o menu e de
            ver o status da loja. */}
        <header
          className="sm:hidden bg-gradient-to-r from-orange-500 to-orange-600 text-white p-4 shadow-md flex items-center justify-between gap-3 z-10"
          style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top))' }}
        >
          {/* Botão hambúrguer — visível apenas em mobile */}
          <button
            className="sm:hidden p-2 rounded-lg text-white hover:bg-white/15 min-h-[44px] min-w-[44px] flex items-center justify-center"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu className="h-7 w-7" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {/* Versão BRANCA: este cabeçalho é from-orange-500 to-orange-600, e
                marca laranja sobre barra laranja não se lê. Mesmo caso do app
                do Entregador. Em fundo claro, a laranja continua valendo. */}
            <img src="/inksa-marca-branca.png" alt="Inksa" className="h-7 w-auto shrink-0" />
            <h1 className="text-lg sm:text-xl font-bold text-white truncate">
              {navItems.find(item => location.pathname.startsWith(item.path))?.name || 'Painel'}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:block text-white/90 text-sm font-medium">
              Bem-vindo, {loading ? '...' : (profile?.restaurant_name || 'Parceiro')}!
            </span>
            {/* Status pill visible on mobile (sidebar is hidden).
                ⚠️ VERDE SÓ QUANDO A LOJA REALMENTE APARECE. Aberta e oculta
                pintada de verde foi o que fez a Premium açaí esperar pedido o
                dia inteiro sem saber que estava fora da vitrine. */}
            <span className={`sm:hidden inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
              !profile?.is_open ? 'bg-red-100 text-red-700'
                : apareceNaVitrine === false ? 'bg-amber-100 text-amber-800'
                : 'bg-green-100 text-green-700'}`}>
              <span className={`w-2 h-2 rounded-full ${
                !profile?.is_open ? 'bg-red-500'
                  : apareceNaVitrine === false ? 'bg-amber-500'
                  : 'bg-green-500 animate-pulse'}`} />
              {!profile?.is_open ? 'Fechado'
                : apareceNaVitrine === false ? 'Oculto' : 'Aberto'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {/* Banner de cadastro incompleto — some sozinho quando o cadastro fica completo */}
          {/* ⚠️ UM AVISO SÓ, EM TODA TELA, COM AS DUAS FALTAS (29/09/2026).
              Antes eram dois avisos separados: este, de endereço, aqui no
              layout; e o de cardápio vazio, só na tela Pedidos. Quem estivesse
              em qualquer outra tela não via metade do motivo — e o crachá
              verde "Aberto" contradizia os dois. */}
          {(cadastroIncompleto || apareceNaVitrine === false) && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold text-amber-900">
                    {apareceNaVitrine === false
                      ? 'Sua loja NÃO está aparecendo para os clientes'
                      : 'Complete seu cadastro para receber pedidos'}
                  </p>
                  <p className="text-sm text-amber-800 mt-0.5">
                    {apareceNaVitrine === false ? (
                      <>
                        Falta <strong>{faltasVitrine.join(' e ')}</strong>. Até lá
                        ela fica fora da vitrine — mesmo com a loja marcada como
                        Aberta. Assim que resolver, ela aparece na hora, sem
                        precisar avisar ninguém.
                      </>
                    ) : (
                      <>
                        Falta: <strong>{missingFields.join(', ')}</strong>. Sem o endereço completo o app
                        não calcula o frete e você não pode ficar <strong>Aberto</strong>.
                      </>
                    )}
                  </p>
                  <button
                    onClick={() => navigate('/configuracoes')}
                    className="inline-flex items-center gap-1 mt-2 text-sm font-bold text-amber-900 hover:text-amber-950"
                  >
                    Completar cadastro agora →
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* "Hoje você é X e repassa Y%" — para TODO parceiro, não só o
              fundador. O selo que vivia aqui só aparecia pra quem tinha
              benefício; quem não tinha nunca via quanto pagava. A faixa se
              monta sozinha a partir da taxa real (ver FaixaDaCategoria). */}
          <FaixaDaCategoria />

          <Outlet />
        </main>
      </div>
    </div>
  );
}
