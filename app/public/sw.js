/*
 * Service worker do Radar: recebe as notificações push e abre o Radar no lugar certo ao
 * tocar nelas. Não guarda páginas nem dados em cache: o app continua sempre online e a
 * atualização de versão segue o version.json, como antes. Ver server/NOTIFICACOES_PUSH.md.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/** Algum Radar aberto e visível neste aparelho (a própria tela já avisa). */
async function radarVisivel() {
  const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return janelas.some((janela) => janela.visibilityState === "visible");
}

function lerAviso(event) {
  try {
    return event.data ? event.data.json() : null;
  } catch {
    return { titulo: "Radar", corpo: event.data ? event.data.text() : "" };
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      const aviso = lerAviso(event) || {};
      if (aviso.pularSeVisivel && (await radarVisivel())) return;
      const url = typeof aviso.url === "string" && aviso.url.startsWith("/") ? aviso.url : "/home";
      await self.registration.showNotification(aviso.titulo || "Radar", {
        body: aviso.corpo || "",
        tag: aviso.tag || undefined,
        // Mesma etiqueta: substitui o aviso anterior, mas vibra e toca de novo.
        renotify: !!aviso.tag,
        icon: "/icones/icon-192.png",
        badge: "/icones/badge-96.png",
        lang: "pt-BR",
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || "/home", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Reaproveita o Radar já aberto: a tela navega sem recarregar (ver services/push.ts).
      const aberta = janelas.find((janela) => new URL(janela.url).origin === self.location.origin);
      if (aberta) {
        await aberta.focus();
        aberta.postMessage({ tipo: "radar-abrir", url: destino });
        return;
      }
      await self.clients.openWindow(destino);
    })(),
  );
});

/* O navegador trocou a inscrição (ex.: chaves renovadas): o app reinscreve ao abrir. */
self.addEventListener("pushsubscriptionchange", () => {});
