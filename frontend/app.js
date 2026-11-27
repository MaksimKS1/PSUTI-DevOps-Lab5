const API_BASE = "/api/v1";

const state = {
  publishedEvents: [],
  isRunning: false,
  abortRequested: false,
  logs: [],
};

const els = {
  backendStatus: document.getElementById("backendStatus"),
  form: document.getElementById("generatorForm"),
  requestCount: document.getElementById("requestCount"),
  minTickets: document.getElementById("minTickets"),
  maxTickets: document.getElementById("maxTickets"),
  cancelShare: document.getElementById("cancelShare"),
  cancelPreview: document.getElementById("cancelPreview"),
  startBtn: document.getElementById("startBtn"),
  stopBtn: document.getElementById("stopBtn"),
  refreshEventsBtn: document.getElementById("refreshEventsBtn"),
  clearLogBtn: document.getElementById("clearLogBtn"),
  validationError: document.getElementById("validationError"),
  progressWrapper: document.getElementById("progressWrapper"),
  progressStage: document.getElementById("progressStage"),
  progressCounter: document.getElementById("progressCounter"),
  progressFill: document.getElementById("progressFill"),
  statEvents: document.getElementById("statEvents"),
  statCreated: document.getElementById("statCreated"),
  statTicketsCreated: document.getElementById("statTicketsCreated"),
  statFailed: document.getElementById("statFailed"),
  statCancelled: document.getElementById("statCancelled"),
  statTicketsCancelled: document.getElementById("statTicketsCancelled"),
  statRemaining: document.getElementById("statRemaining"),
  statActualShare: document.getElementById("statActualShare"),
  eventsBadge: document.getElementById("eventsBadge"),
  eventsTableBody: document.getElementById("eventsTableBody"),
  logFilter: document.getElementById("logFilter"),
  logCount: document.getElementById("logCount"),
  logTableBody: document.getElementById("logTableBody"),
};

function generateUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffleArray(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showError(message) {
  els.validationError.textContent = message;
  els.validationError.classList.remove("hidden");
}

function hideError() {
  els.validationError.textContent = "";
  els.validationError.classList.add("hidden");
}

function updateProgress(stage, current, total) {
  els.progressWrapper.classList.remove("hidden");
  els.progressStage.textContent = stage;
  els.progressCounter.textContent = `${current} / ${total}`;
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  els.progressFill.style.width = `${pct}%`;
}

function updateCancelPreview() {
  const pct = Number.parseFloat(els.cancelShare.value);
  if (Number.isNaN(pct) || pct < 0 || pct > 100) {
    els.cancelPreview.textContent = "Введите значение от 0 до 100%";
    return;
  }
  els.cancelPreview.textContent = `Будет отменено ${pct}% от успешно созданных броней`;
}

async function extractErrorMessage(response) {
  try {
    const data = await response.json();
    if (data?.error?.message) {
      return `${data.error.code || "ERROR"}: ${data.error.message}`;
    }
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
    }
    if (data?.message) return data.message;
    return JSON.stringify(data);
  } catch {
    return response.statusText || "Ошибка HTTP-запроса";
  }
}

function extractPageItems(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
}

function extractTotalPages(payload, pageSize, itemsCount) {
  const direct =
    payload?.meta?.total_pages ??
    payload?.meta?.pages ??
    payload?.pagination?.total_pages ??
    payload?.pagination?.pages ??
    payload?.total_pages ??
    payload?.pages;

  if (typeof direct === "number" && direct >= 0) return direct;

  const total =
    payload?.meta?.total ??
    payload?.pagination?.total ??
    payload?.total;

  if (typeof total === "number" && total >= 0) {
    return Math.ceil(total / pageSize);
  }

  return itemsCount < pageSize ? 1 : null;
}

function getAvailableTickets(eventObj) {
  if (eventObj?.availability && typeof eventObj.availability.remaining_tickets === "number") {
    return eventObj.availability.remaining_tickets;
  }
  if (eventObj?.availability && typeof eventObj.availability.available_tickets === "number") {
    return eventObj.availability.available_tickets;
  }
  if (eventObj?.availability && typeof eventObj.availability.available === "number") {
    return eventObj.availability.available;
  }
  if (typeof eventObj?.available_tickets === "number") {
    return eventObj.available_tickets;
  }
  if (typeof eventObj?.remaining_tickets === "number") {
    return eventObj.remaining_tickets;
  }
  return "—";
}

function renderEventsTable(events) {
  els.eventsBadge.textContent = `${events.length} шт.`;
  if (events.length === 0) {
    els.eventsTableBody.innerHTML =
      '<tr class="empty-row"><td colspan="6">Опубликованные события не найдены.</td></tr>';
    return;
  }

  els.eventsTableBody.innerHTML = events
    .map((ev) => {
      const price = typeof ev.price_rub === "number" ? `${ev.price_rub} ₽` : "—";
      const quota = typeof ev.ticket_quota === "number" ? ev.ticket_quota : "—";
      const avail = getAvailableTickets(ev);
      return `
        <tr>
          <td>${escapeHtml(ev.title || "Без названия")}</td>
          <td>${escapeHtml(ev.genre_code || "—")}</td>
          <td>${escapeHtml(price)}</td>
          <td>${escapeHtml(quota)}</td>
          <td>${escapeHtml(avail)}</td>
          <td class="mono">${escapeHtml(ev.id || "—")}</td>
        </tr>
      `;
    })
    .join("");
}

function renderLogs() {
  const filter = els.logFilter.value;
  const filtered = state.logs.filter((entry) => {
    if (filter === "create-ok") return entry.phase === "create" && entry.isOk;
    if (filter === "cancel-ok") return entry.phase === "cancel" && entry.isOk;
    if (filter === "error") return !entry.isOk;
    return true;
  });

  els.logCount.textContent = `${filtered.length} из ${state.logs.length}`;

  if (filtered.length === 0) {
    els.logTableBody.innerHTML =
      '<tr class="empty-row"><td colspan="7">Записей по выбранному фильтру нет.</td></tr>';
    return;
  }

  els.logTableBody.innerHTML = filtered
    .slice()
    .reverse()
    .map((entry) => {
      const phaseBadge =
        entry.phase === "create"
          ? '<span class="pill pill-create">Создание</span>'
          : '<span class="pill pill-cancel">Отмена</span>';
      const statusClass = entry.isOk ? "text-success" : "text-danger";

      return `
        <tr>
          <td>${entry.index}</td>
          <td>${phaseBadge}</td>
          <td>${escapeHtml(entry.eventTitle)}</td>
          <td>${entry.quantity}</td>
          <td class="mono">${entry.reservationId ? escapeHtml(entry.reservationId) : "—"}</td>
          <td class="mono">${escapeHtml(entry.httpStatus)}</td>
          <td class="${statusClass}">${escapeHtml(entry.message)}</td>
        </tr>
      `;
    })
    .join("");
}

function appendLog(entry) {
  state.logs.push({
    index: state.logs.length + 1,
    ...entry,
  });
  renderLogs();
}

async function checkHealthAndLoadEvents() {
  try {
    const healthRes = await fetch("/health/ready");
    if (!healthRes.ok) throw new Error(`HTTP ${healthRes.status}`);
    els.backendStatus.textContent = "API готово к работе";
    els.backendStatus.className = "status-badge ok";
  } catch {
    els.backendStatus.textContent = "API недоступно";
    els.backendStatus.className = "status-badge err";
  }

  try {
    const allEvents = [];
    let page = 1;
    const pageSize = 100;
    const maxPagesSafety = 50;

    while (page <= maxPagesSafety) {
      const url = `${API_BASE}/events?status=published&include=availability&page=${page}&page_size=${pageSize}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(await extractErrorMessage(res));

      const payload = await res.json();
      const items = extractPageItems(payload);
      allEvents.push(...items);

      const totalPages = extractTotalPages(payload, pageSize, items.length);
      if (items.length === 0 || items.length < pageSize) break;
      if (totalPages !== null && page >= totalPages) break;
      page += 1;
    }

    state.publishedEvents = allEvents;
    els.statEvents.textContent = String(allEvents.length);
    renderEventsTable(allEvents);
  } catch (err) {
    els.statEvents.textContent = "Ошибка";
    els.eventsBadge.textContent = "Ошибка";
    showError(`Не удалось загрузить опубликованные события: ${err.message}`);
  }
}

async function runGenerationAndCancellation(e) {
  e.preventDefault();
  if (state.isRunning) return;
  hideError();

  const requestCount = Number.parseInt(els.requestCount.value, 10);
  const minTickets = Number.parseInt(els.minTickets.value, 10);
  const maxTickets = Number.parseInt(els.maxTickets.value, 10);
  const cancelShare = Number.parseFloat(els.cancelShare.value);

  if (!Number.isInteger(requestCount) || requestCount < 1 || requestCount > 500) {
    return showError("Количество запросов должно быть целым числом от 1 до 500.");
  }
  if (!Number.isInteger(minTickets) || minTickets < 1) {
    return showError("Минимальное количество билетов должно быть целым числом >= 1.");
  }
  if (!Number.isInteger(maxTickets) || maxTickets < minTickets) {
    return showError("Максимальное количество билетов должно быть >= минимального.");
  }
  if (Number.isNaN(cancelShare) || cancelShare < 0 || cancelShare > 100) {
    return showError("Доля отменяемых бронирований должна быть от 0 до 100%.");
  }

  if (state.publishedEvents.length === 0) {
    await checkHealthAndLoadEvents();
    if (state.publishedEvents.length === 0) {
      return showError("Нет опубликованных событий (status=published) для бронирования.");
    }
  }

  state.isRunning = true;
  state.abortRequested = false;
  els.startBtn.disabled = true;
  els.refreshEventsBtn.disabled = true;
  els.stopBtn.classList.remove("hidden");

  let createdCount = 0;
  let ticketsCreated = 0;
  let failedCount = 0;
  let cancelledCount = 0;
  let ticketsCancelled = 0;
  const createdReservations = [];

  const refreshStats = () => {
    els.statCreated.textContent = String(createdCount);
    els.statTicketsCreated.textContent = `${ticketsCreated} бил.`;
    els.statFailed.textContent = String(failedCount);
    els.statCancelled.textContent = String(cancelledCount);
    els.statTicketsCancelled.textContent = `${ticketsCancelled} бил.`;
    els.statRemaining.textContent = String(createdCount - cancelledCount);
    const actualPct = createdCount > 0 ? Math.round((cancelledCount / createdCount) * 100) : 0;
    els.statActualShare.textContent = `отменено ${actualPct}%`;
  };
  refreshStats();

  try {
    // Этап 1: Генерация случайных бронирований
    for (let i = 1; i <= requestCount; i++) {
      if (state.abortRequested) break;
      updateProgress("Этап 1/2: Генерация бронирований", i, requestCount);

      const randomEvent =
        state.publishedEvents[Math.floor(Math.random() * state.publishedEvents.length)];
      const quantity = randomInt(minTickets, maxTickets);

      try {
        const res = await fetch(`${API_BASE}/reservations`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": generateUUID(),
          },
          body: JSON.stringify({
            event_id: randomEvent.id,
            quantity,
          }),
        });

        if (res.ok) {
          const raw = await res.json();
          const booking = raw?.data && !raw?.id ? raw.data : raw;
          createdCount += 1;
          ticketsCreated += quantity;
          createdReservations.push({
            id: booking.id,
            eventTitle: randomEvent.title || randomEvent.id,
            quantity,
          });
          refreshStats();

          const priceText =
            typeof booking.total_price_rub === "number"
              ? ` (${booking.total_price_rub} ₽)`
              : "";

          appendLog({
            phase: "create",
            eventTitle: randomEvent.title || randomEvent.id,
            quantity,
            reservationId: booking.id,
            httpStatus: res.status,
            message: `Подтверждено${priceText}`,
            isOk: true,
          });
        } else {
          failedCount += 1;
          refreshStats();
          const errMsg = await extractErrorMessage(res);
          appendLog({
            phase: "create",
            eventTitle: randomEvent.title || randomEvent.id,
            quantity,
            reservationId: null,
            httpStatus: res.status,
            message: errMsg,
            isOk: false,
          });
        }
      } catch (networkErr) {
        failedCount += 1;
        refreshStats();
        appendLog({
          phase: "create",
          eventTitle: randomEvent.title || randomEvent.id,
          quantity,
          reservationId: null,
          httpStatus: "ERR",
          message: networkErr.message,
          isOk: false,
        });
      }
    }

    // Этап 2: Отмена заданной доли созданных бронирований
    const targetCancelCount = Math.round(createdReservations.length * (cancelShare / 100));
    const toCancel = shuffleArray(createdReservations).slice(0, targetCancelCount);

    for (let i = 0; i < toCancel.length; i++) {
      if (state.abortRequested) break;
      const target = toCancel[i];
      updateProgress("Этап 2/2: Отмена доли бронирований", i + 1, toCancel.length);

      try {
        const res = await fetch(`${API_BASE}/reservations/${target.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "cancelled" }),
        });

        if (res.ok) {
          cancelledCount += 1;
          ticketsCancelled += target.quantity;
          refreshStats();

          appendLog({
            phase: "cancel",
            eventTitle: target.eventTitle,
            quantity: target.quantity,
            reservationId: target.id,
            httpStatus: res.status,
            message: "Отменено (cancelled)",
            isOk: true,
          });
        } else {
          const errMsg = await extractErrorMessage(res);
          appendLog({
            phase: "cancel",
            eventTitle: target.eventTitle,
            quantity: target.quantity,
            reservationId: target.id,
            httpStatus: res.status,
            message: `Ошибка отмены: ${errMsg}`,
            isOk: false,
          });
        }
      } catch (networkErr) {
        appendLog({
          phase: "cancel",
          eventTitle: target.eventTitle,
          quantity: target.quantity,
          reservationId: target.id,
          httpStatus: "ERR",
          message: networkErr.message,
          isOk: false,
        });
      }
    }

    if (state.abortRequested) {
      updateProgress("Остановлено пользователем", 1, 1);
    } else if (toCancel.length === 0) {
      updateProgress("Завершено (отмена не требовалась)", 1, 1);
    } else {
      updateProgress("Завершено", toCancel.length, toCancel.length);
    }

    // Обновляем остатки билетов после прогона
    await checkHealthAndLoadEvents();
  } finally {
    state.isRunning = false;
    els.startBtn.disabled = false;
    els.refreshEventsBtn.disabled = false;
    els.stopBtn.classList.add("hidden");
  }
}

els.form.addEventListener("submit", runGenerationAndCancellation);
els.cancelShare.addEventListener("input", updateCancelPreview);
els.refreshEventsBtn.addEventListener("click", checkHealthAndLoadEvents);
els.stopBtn.addEventListener("click", () => {
  state.abortRequested = true;
});
els.logFilter.addEventListener("change", renderLogs);
els.clearLogBtn.addEventListener("click", () => {
  state.logs = [];
  renderLogs();
});

updateCancelPreview();
checkHealthAndLoadEvents();
