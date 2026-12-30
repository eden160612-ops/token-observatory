(function () {
  "use strict";

  const DATA_URL = "data/ledger.json";
  const LEDGER_PAGE_SIZE = 8;
  const PALETTE = [
    "#8839EF",
    "#1E66F5",
    "#7287FD",
    "#209FB5",
    "#FE640B",
    "#DF8E1D",
    "#40A02B",
    "#EA76CB",
    "#179299",
    "#DC8A78",
    "#7C7F93",
    "#04A5E5",
    "#E64553",
    "#D20F39",
    "#DD7878",
    "#A6E3A1",
    "#89DCEB",
    "#CBA6F7",
    "#F5C2E7",
    "#F9E2AF"
  ];
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const MODEL_FALLBACK_PALETTE = [
    "#1E66F5",
    "#7287FD",
    "#04A5E5",
    "#179299",
    "#40A02B",
    "#DF8E1D",
    "#FE640B"
  ];
  const MODEL_KNOWN_COLORS = {
    "dreamina-seedance-2-0": "#1E66F5",
    "dreamina-seedance-2-0-fast": "#7287FD",
    "dreamina-seedance-2-0-mini": "#04A5E5",
    "dreamina-seedance-2-5": "#179299",
    "dreamina-seedance-2-5-flash": "#40A02B",
    "dreamina-seedance-2-6": "#DF8E1D",
    "dreamina-seedance-2-6-flash": "#FE640B"
  };
  const MODEL_UNSPLIT = "未拆分";

  const state = {
    model: null,
    loadState: "loading",
    range: "all",
    account: "all",
    query: "",
    ledgerExpanded: false,
    hideZero: true,
    modelRange: "all",
    modelFilter: "all"
  };

  const el = {};
  const chartInstances = {};
  let lastDataText = null;
  let fetching = false;
  let activeNavFrame = 0;
  let resizeTimer = 0;
  let activeChartKey = null;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  function init() {
    cacheElements();
    bindEvents();
    initScrollSpy();
    loadLedger();
    window.setInterval(function () {
      if (document.visibilityState === "visible") {
        loadLedger();
      }
    }, 10000);
  }

  function cacheElements() {
    [
      "syncStatus",
      "syncText",
      "heroDate",
      "heroValue",
      "heroUnit",
      "heroDelta",
      "heroAccounts",
      "heroRange",
      "heroLatest",
      "heroLatestDate",
      "metricAvg",
      "metricPeak",
      "metricPeakDate",
      "metricDays",
      "chartLegend",
      "chartSummary",
      "chartScroll",
      "trendChart",
      "chartEmpty",
      "chartEmptyTitle",
      "chartEmptyText",
      "accountFilter",
      "accountGrid",
      "ledgerCount",
      "ledgerList",
      "ledgerSearch",
      "ledgerMore",
      "hideZero",
      "footerUpdated",
      "chartTooltip",
      "modelTotal",
      "modelShareBar",
      "modelLeadText",
      "modelList",
      "modelChartLegend",
      "modelChartSummary",
      "modelChartScroll",
      "modelTrendChart",
      "modelChartEmpty",
      "modelChartEmptyTitle",
      "modelChartEmptyText",
      "modelReset"
    ].forEach(function (id) {
      el[id] = document.getElementById(id);
    });

    el.onboarding = document.getElementById("onboarding");
    el.accounts = document.getElementById("accounts");
    el.ledger = document.getElementById("ledger");
    el.models = document.getElementById("models");
    el.trend = document.getElementById("trend");
    el.rangeButtons = Array.prototype.slice.call(
      document.querySelectorAll(".seg-btn[data-range]")
    );
    el.modelRangeButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-model-range]")
    );
    el.navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav-link"));
    el.dataNavLinks = Array.prototype.slice.call(
      document.querySelectorAll("[data-nav-requires-data]")
    );

    chartInstances.account = {
      svg: el.trendChart,
      scroll: el.chartScroll,
      chart: null
    };
    chartInstances.model = {
      svg: el.modelTrendChart,
      scroll: el.modelChartScroll,
      chart: null
    };
  }

  function bindEvents() {
    el.rangeButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const nextRange = button.dataset.range;
        if (nextRange !== "7" && nextRange !== "30" && nextRange !== "all") {
          return;
        }
        state.range = nextRange;
        refreshChart();
      });
    });

    el.accountFilter.addEventListener("change", function () {
      state.account = el.accountFilter.value || "all";
      updateAccountSelection();
      refreshChart();
    });

    el.modelRangeButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        const nextRange = button.dataset.modelRange;
        if (nextRange !== "7" && nextRange !== "30" && nextRange !== "all") {
          return;
        }
        state.modelRange = nextRange;
        refreshModelChart();
      });
    });

    el.modelList.addEventListener("click", function (event) {
      const row = event.target.closest(".model-row");
      if (!row || !row.dataset.model) {
        return;
      }

      const modelName = row.dataset.model;
      state.modelFilter = state.modelFilter === modelName ? "all" : modelName;
      if (
        state.modelFilter !== "all" &&
        state.modelRange !== "all" &&
        getModelChartData().series.length === 0
      ) {
        state.modelRange = "all";
      }
      updateModelSelection();
      refreshModelChart();
    });

    el.modelReset.addEventListener("click", function () {
      state.modelFilter = "all";
      updateModelSelection();
      refreshModelChart();
    });

    el.accountGrid.addEventListener("click", function (event) {
      const card = event.target.closest(".account-card");
      if (!card || !card.dataset.account) {
        return;
      }

      const accountName = card.dataset.account;
      if (state.account === accountName) {
        state.account = "all";
      } else {
        state.account = accountName;
        if (state.range !== "all" && getChartData().days.length === 0) {
          state.range = "all";
        }
      }

      updateAccountSelection();
      refreshChart();
      scrollToTrend();
    });

    el.ledgerSearch.addEventListener("input", function () {
      state.query = el.ledgerSearch.value;
      renderLedger();
    });

    el.ledgerMore.addEventListener("click", function () {
      state.ledgerExpanded = !state.ledgerExpanded;
      renderLedger();
    });

    el.hideZero.addEventListener("change", function () {
      state.hideZero = el.hideZero.checked;
      renderLedger();
    });

    bindChartEvents("account");
    bindChartEvents("model");

    document.addEventListener("pointerdown", function (event) {
      if (!activeChartKey) {
        return;
      }
      const instance = chartInstances[activeChartKey];
      if (!instance || !instance.svg.contains(event.target)) {
        hideChartTooltip();
      }
    });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        loadLedger();
      }
    });

    window.addEventListener(
      "scroll",
      function () {
        hideChartTooltip();
        scheduleActiveNavUpdate();
      },
      { passive: true }
    );

    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        if (state.model) {
          refreshChart();
          refreshModelChart();
        }
        scheduleActiveNavUpdate();
      }, 140);
    });
  }

  function bindChartEvents(key) {
    const instance = chartInstances[key];
    if (!instance || !instance.svg) {
      return;
    }

    const svg = instance.svg;
    const pointerHandler = function (event) {
      handleChartPointer(key, event);
    };
    svg.addEventListener("pointerover", pointerHandler);
    svg.addEventListener("pointermove", pointerHandler);
    svg.addEventListener("pointerdown", pointerHandler);
    svg.addEventListener("pointerleave", hideChartTooltip);
    svg.addEventListener("pointercancel", hideChartTooltip);

    svg.addEventListener("focusin", function (event) {
      const hit = event.target.closest ? event.target.closest(".c-hit") : null;
      if (!hit) {
        return;
      }
      const rect = hit.getBoundingClientRect();
      showChartTooltip(
        key,
        Number(hit.dataset.index),
        rect.left + rect.width / 2,
        rect.top + Math.min(rect.height * 0.55, 80)
      );
    });
    svg.addEventListener("focusout", hideChartTooltip);
    svg.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        hideChartTooltip();
      }
    });

    if (instance.scroll) {
      instance.scroll.addEventListener("scroll", hideChartTooltip, { passive: true });
    }
  }

  /* ---------- loading and normalization ---------- */

  async function loadLedger() {
    if (fetching) {
      return;
    }
    fetching = true;

    if (!state.model) {
      setStatus("loading", "正在连接台账");
    }

    try {
      const response = await fetch(DATA_URL + "?t=" + Date.now(), {
        cache: "no-store"
      });
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }

      const text = await response.text();

      if (text === lastDataText) {
        state.loadState = "ready";
        setStatus(
          "synced",
          state.model && state.model.records.length ? "已同步" : "等待录入"
        );
        return;
      }

      const raw = JSON.parse(text);
      const normalized = normalizeData(raw);
      const model = buildModel(normalized);

      lastDataText = text;
      state.model = model;
      state.loadState = "ready";

      if (state.account !== "all" && !model.accounts.some(function (a) {
        return a.name === state.account;
      })) {
        state.account = "all";
      }
      if (!model.records.length) {
        state.account = "all";
      }

      renderAll();
      setStatus("synced", model.records.length ? "已同步" : "等待录入");
    } catch (error) {
      console.error("Token 台账读取失败", error);
      if (!state.model) {
        state.loadState = "error";
        setStatus("offline", "未连接");
        renderUnavailable();
      } else {
        setStatus("offline", "重连中");
      }
    } finally {
      fetching = false;
    }
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("台账文件格式不正确");
    }

    const meta = raw.meta && typeof raw.meta === "object" ? raw.meta : {};
    const accountMap = new Map();
    const modelMap = new Map();
    const rawAccounts = Array.isArray(raw.accounts) ? raw.accounts : [];
    const rawModels = Array.isArray(raw.models) ? raw.models : [];

    function ensureModelMeta(name, color) {
      if (!name) {
        return null;
      }
      if (!modelMap.has(name)) {
        modelMap.set(name, {
          name: name,
          color: normalizeModelColor(color, name, modelMap.size)
        });
      }
      return modelMap.get(name);
    }

    rawModels.forEach(function (item) {
      if (!item || typeof item !== "object") {
        return;
      }
      const name = String(item.name == null ? "" : item.name).trim();
      ensureModelMeta(name, item.color);
    });

    rawAccounts.forEach(function (item) {
      if (!item || typeof item !== "object") {
        return;
      }
      const name = String(item.name == null ? "" : item.name).trim();
      if (!name || accountMap.has(name)) {
        return;
      }
      accountMap.set(name, {
        name: name,
        color: normalizeColor(item.color, accountMap.size)
      });
    });

    const rawRecords = Array.isArray(raw.records) ? raw.records : [];
    const uniqueRecords = new Map();
    let skipped = 0;

    rawRecords.forEach(function (item) {
      if (!item || typeof item !== "object") {
        skipped += 1;
        return;
      }

      const date = String(item.date == null ? "" : item.date).trim();
      const account = String(item.account == null ? "" : item.account).trim();
      const tokens = Number(item.tokens);

      if (!isValidDateString(date) || !account || !Number.isFinite(tokens) || tokens < 0) {
        skipped += 1;
        return;
      }

      if (!accountMap.has(account)) {
        accountMap.set(account, {
          name: account,
          color: normalizeColor(null, accountMap.size)
        });
      }

      const roundedTokens = Math.round(tokens);
      uniqueRecords.set(date + "\u0000" + account, {
        date: date,
        account: account,
        tokens: roundedTokens,
        models: normalizeRecordModels(item.models, roundedTokens),
        note: String(item.note == null ? "" : item.note),
        source: String(item.source == null ? "截图" : item.source)
      });
    });

    if (skipped > 0) {
      console.warn("已忽略 " + skipped + " 条格式不完整的记录。");
    }

    const records = Array.from(uniqueRecords.values()).sort(function (a, b) {
      return a.date.localeCompare(b.date) || a.account.localeCompare(b.account, "zh-Hans-CN");
    });

    return {
      meta: meta,
      accounts: Array.from(accountMap.values()),
      models: Array.from(modelMap.values()),
      records: records
    };

    function normalizeRecordModels(value, tokens) {
      if (tokens <= 0) {
        return {};
      }

      const entries = [];
      if (value && typeof value === "object" && !Array.isArray(value)) {
        Object.keys(value).forEach(function (rawName) {
          const name = String(rawName).trim();
          const amount = Number(value[rawName]);
          if (!name || !Number.isFinite(amount) || amount <= 0) {
            return;
          }
          const rounded = Math.round(amount);
          if (rounded <= 0) {
            return;
          }
          ensureModelMeta(name);
          entries.push([name, rounded]);
        });
      }

      if (!entries.length) {
        ensureModelMeta(MODEL_UNSPLIT);
        return { [MODEL_UNSPLIT]: tokens };
      }

      let sum = entries.reduce(function (total, entry) {
        return total + entry[1];
      }, 0);

      if (sum < tokens) {
        ensureModelMeta(MODEL_UNSPLIT);
        entries.push([MODEL_UNSPLIT, tokens - sum]);
      } else if (sum > tokens) {
        const allocated = allocateAmounts(
          tokens,
          entries.map(function (entry) {
            return entry[1];
          })
        );
        entries.forEach(function (entry, index) {
          entry[1] = allocated[index];
        });
      }

      const result = {};
      entries.forEach(function (entry) {
        if (entry[1] > 0) {
          result[entry[0]] = (result[entry[0]] || 0) + entry[1];
        }
      });
      sum = Object.keys(result).reduce(function (total, name) {
        return total + result[name];
      }, 0);
      if (sum !== tokens) {
        result[MODEL_UNSPLIT] = (result[MODEL_UNSPLIT] || 0) + (tokens - sum);
      }
      return result;
    }
  }

  function allocateAmounts(total, weights) {
    const weightSum = weights.reduce(function (sum, weight) {
      return sum + weight;
    }, 0);
    if (!(weightSum > 0)) {
      return weights.map(function () {
        return 0;
      });
    }

    const rawValues = weights.map(function (weight) {
      return (total * weight) / weightSum;
    });
    const values = rawValues.map(Math.floor);
    let remainder = total - values.reduce(function (sum, value) {
      return sum + value;
    }, 0);
    const order = rawValues
      .map(function (value, index) {
        return { index: index, fraction: value - Math.floor(value) };
      })
      .sort(function (a, b) {
        return b.fraction - a.fraction || a.index - b.index;
      });

    for (let index = 0; index < order.length && remainder > 0; index += 1) {
      values[order[index].index] += 1;
      remainder -= 1;
    }
    return values;
  }

  function normalizeColor(value, index) {
    const color = String(value == null ? "" : value).trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
      return color;
    }
    return PALETTE[index % PALETTE.length];
  }

  function normalizeModelColor(value, name, index) {
    const color = String(value == null ? "" : value).trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
      return color;
    }
    if (name === MODEL_UNSPLIT) {
      return "#b6bdc8";
    }
    if (MODEL_KNOWN_COLORS[name]) {
      return MODEL_KNOWN_COLORS[name];
    }
    return MODEL_FALLBACK_PALETTE[index % MODEL_FALLBACK_PALETTE.length];
  }

  function buildModel(data) {
    const records = data.records;
    const dates = Array.from(new Set(records.map(function (r) { return r.date; }))).sort();
    const dailyTotals = new Map();
    const dailyRecords = new Map();
    const byDateAccount = new Map();

    records.forEach(function (record) {
      dailyTotals.set(record.date, (dailyTotals.get(record.date) || 0) + record.tokens);
      if (!dailyRecords.has(record.date)) {
        dailyRecords.set(record.date, []);
      }
      dailyRecords.get(record.date).push(record);

      if (!byDateAccount.has(record.date)) {
        byDateAccount.set(record.date, new Map());
      }
      byDateAccount.get(record.date).set(record.account, record.tokens);
    });

    const latestDate = dates.length ? dates[dates.length - 1] : null;
    const latestDateObj = latestDate ? parseDate(latestDate) : null;
    const prevDate = dates.length > 1 ? dates[dates.length - 2] : null;
    const latestTotal = latestDate ? dailyTotals.get(latestDate) : 0;
    const yesterdayDateObj = latestDateObj ? addDays(latestDateObj, -1) : null;
    const yesterdayDate = yesterdayDateObj ? toISODate(yesterdayDateObj) : null;
    const yesterdayTotal = yesterdayDate ? dailyTotals.get(yesterdayDate) || 0 : 0;
    const dayBeforeDateObj = yesterdayDateObj ? addDays(yesterdayDateObj, -1) : null;
    const dayBeforeDate = dayBeforeDateObj ? toISODate(dayBeforeDateObj) : null;
    const dayBeforeTotal = dayBeforeDate ? dailyTotals.get(dayBeforeDate) || 0 : 0;

    const grandTotal = records.reduce(function (sum, record) {
      return sum + record.tokens;
    }, 0);
    const dailyAvg = dates.length ? grandTotal / dates.length : 0;

    const accountNamesWithRecords = new Set(
      records.map(function (record) {
        return record.account;
      })
    );
    const activeAccounts = data.accounts.filter(function (account) {
      return accountNamesWithRecords.has(account.name);
    });

    const accountColors = new Map();
    activeAccounts.forEach(function (account) {
      accountColors.set(account.name, account.color);
    });

    const cards = activeAccounts.map(function (account) {
      const accountRecords = records.filter(function (record) {
        return record.account === account.name;
      });
      const latest = accountRecords[accountRecords.length - 1];
      const total = accountRecords.reduce(function (sum, record) {
        return sum + record.tokens;
      }, 0);
      const values = dates.map(function (date) {
        const dayMap = byDateAccount.get(date);
        const value = dayMap ? dayMap.get(account.name) : undefined;
        return value === undefined ? null : value;
      });

      return {
        name: account.name,
        color: account.color,
        latest: latest ? { date: latest.date, tokens: latest.tokens } : null,
        total: total,
        values: values,
        share: grandTotal > 0 ? (total / grandTotal) * 100 : 0
      };
    });

    cards.sort(function (a, b) {
      return (
        b.total - a.total ||
        a.name.localeCompare(b.name, "zh-Hans-CN")
      );
    });

    let peak = null;
    dates.forEach(function (date) {
      const total = dailyTotals.get(date) || 0;
      if (!peak || total > peak.total) {
        peak = { date: date, total: total };
      }
    });

    const modelTotals = new Map();
    const modelDays = new Map();
    data.models.forEach(function (modelInfo) {
      modelTotals.set(modelInfo.name, 0);
      modelDays.set(modelInfo.name, new Set());
    });

    records.forEach(function (record) {
      const breakdown = record.models || {};
      Object.keys(breakdown).forEach(function (name) {
        const value = breakdown[name] || 0;
        if (!modelTotals.has(name)) {
          modelTotals.set(name, 0);
          modelDays.set(name, new Set());
        }
        if (value > 0) {
          modelTotals.set(name, (modelTotals.get(name) || 0) + value);
          modelDays.get(name).add(record.date);
        }
      });
    });

    const modelCards = data.models
      .map(function (modelInfo) {
        const total = modelTotals.get(modelInfo.name) || 0;
        return {
          name: modelInfo.name,
          color: modelInfo.color,
          total: total,
          days: modelDays.get(modelInfo.name) ? modelDays.get(modelInfo.name).size : 0,
          share: grandTotal > 0 ? (total / grandTotal) * 100 : 0
        };
      })
      .sort(function (a, b) {
        return (
          b.total - a.total ||
          a.name.localeCompare(b.name, "zh-Hans-CN")
        );
      });

    const dailyGroups = dates
      .slice()
      .reverse()
      .map(function (date) {
        return {
          date: date,
          total: dailyTotals.get(date) || 0,
          records: dailyRecords
            .get(date)
            .slice()
            .sort(function (a, b) {
              return b.tokens - a.tokens || a.account.localeCompare(b.account, "zh-Hans-CN");
            })
        };
      });

    return {
      meta: data.meta,
      accounts: activeAccounts,
      accountColors: accountColors,
      models: data.models,
      modelCards: modelCards,
      records: records,
      dates: dates,
      firstDate: dates.length ? dates[0] : null,
      latestDate: latestDate,
      latestDateObj: latestDateObj,
      prevDate: prevDate,
      latestTotal: latestTotal,
      yesterdayDate: yesterdayDate,
      yesterdayDateObj: yesterdayDateObj,
      yesterdayTotal: yesterdayTotal,
      dayBeforeDate: dayBeforeDate,
      dayBeforeDateObj: dayBeforeDateObj,
      dayBeforeTotal: dayBeforeTotal,
      dailyTotals: dailyTotals,
      dailyGroups: dailyGroups,
      cards: cards,
      peak: peak,
      grandTotal: grandTotal,
      dailyAvg: dailyAvg
    };
  }

  /* ---------- rendering ---------- */

  function renderAll() {
    const model = state.model;
    const hasRecords = Boolean(model && model.records.length);

    el.onboarding.hidden = hasRecords;
    el.accounts.hidden = !hasRecords;
    el.models.hidden = !hasRecords;
    el.ledger.hidden = !hasRecords;
    el.dataNavLinks.forEach(function (link) {
      link.hidden = !hasRecords;
    });

    populateAccountSelect();
    renderHero();
    updateFooter();

    if (hasRecords) {
      renderModels();
      renderAccounts();
      renderLedger();
    } else {
      el.modelList.innerHTML = "";
      el.modelShareBar.innerHTML = "";
      el.modelTotal.textContent = "—";
      el.modelLeadText.textContent = "等待记录";
      el.accountGrid.innerHTML = "";
      el.ledgerList.innerHTML = "";
    }

    refreshChart();
    refreshModelChart();
    scheduleActiveNavUpdate();
  }

  function renderUnavailable() {
    el.heroDate.textContent = "尚未读到数据";
    el.heroValue.textContent = "待";
    el.heroUnit.textContent = "录入";
    el.heroUnit.classList.remove("is-long");
    el.heroDelta.textContent = "数据服务未连接";
    el.heroDelta.className = "delta-chip is-muted";
    el.heroAccounts.textContent = "0";
    el.heroRange.textContent = "等待数据";
    el.heroLatest.textContent = "—";
    el.heroLatestDate.textContent = "—";
    el.metricAvg.textContent = "—";
    el.metricPeak.textContent = "—";
    el.metricPeakDate.textContent = "尚无记录";
    el.metricDays.textContent = "—";
    el.chartScroll.hidden = true;
    el.chartEmpty.hidden = false;
    el.chartEmptyTitle.textContent = "数据读取失败";
    el.chartEmptyText.textContent =
      "确认网络连接正常。恢复后这个页面会自动重试，不需要手动刷新。";
    el.chartLegend.innerHTML = "";
    el.chartSummary.textContent = "等待数据";
    el.trendChart.innerHTML = "";
    el.footerUpdated.textContent = "尚未读到数据";
    el.models.hidden = true;
    el.modelList.innerHTML = "";
    el.modelShareBar.innerHTML = "";
    el.modelTotal.textContent = "—";
    el.modelLeadText.textContent = "等待数据";
    el.modelChartScroll.hidden = true;
    el.modelChartEmpty.hidden = false;
    el.modelChartEmptyTitle.textContent = "数据读取失败";
    el.modelChartEmptyText.textContent = "恢复后，这里会自动出现模型消耗。";
    el.modelChartLegend.innerHTML = "";
    el.modelChartSummary.textContent = "等待数据";
    el.modelTrendChart.innerHTML = "";
    if (chartInstances.account) {
      chartInstances.account.chart = null;
    }
    if (chartInstances.model) {
      chartInstances.model.chart = null;
    }
  }

  function renderHero() {
    const model = state.model;

    if (!model || !model.dates.length) {
      el.heroDate.textContent = "等待第一张截图";
      el.heroValue.textContent = "待";
      el.heroUnit.textContent = "录入";
      el.heroUnit.classList.remove("is-long");
      el.heroDelta.textContent = "等待第一张截图";
      el.heroDelta.className = "delta-chip is-muted";
      el.heroAccounts.textContent = "0";
      el.heroRange.textContent = "等待录入";
      el.heroLatest.textContent = "—";
      el.heroLatestDate.textContent = "—";
      el.metricAvg.textContent = "—";
      el.metricPeak.textContent = "—";
      el.metricPeakDate.textContent = "尚无记录";
      el.metricDays.textContent = "—";
      return;
    }

    const latestDate = model.latestDateObj;
    el.heroDate.textContent =
      latestDate.getFullYear() +
      " / " +
      pad2(latestDate.getMonth() + 1) +
      " / " +
      pad2(latestDate.getDate()) +
      " · " +
      weekdayCN(model.latestDate);

    const totalNumber = formatHero(model.grandTotal);
    el.heroValue.textContent = totalNumber.value;
    el.heroUnit.textContent = totalNumber.unit;
    el.heroUnit.classList.toggle("is-long", totalNumber.long);
    el.heroLatestDate.textContent = model.yesterdayDate ? formatShortDate(model.yesterdayDate) : "—";
    el.heroLatest.textContent = formatCompact(model.yesterdayTotal);

    let deltaText = "暂无前一日数据";
    let deltaTone = "flat";

    if (model.yesterdayDate && model.dayBeforeDate) {
      const previousTotal = model.dayBeforeTotal;
      if (previousTotal === 0) {
        if (model.yesterdayTotal > 0) {
          deltaText = "前一日无消耗";
          deltaTone = "up";
        } else {
          deltaText = "与前一日持平";
          deltaTone = "flat";
        }
      } else {
        const percent = ((model.yesterdayTotal - previousTotal) / previousTotal) * 100;
        if (Math.abs(percent) < 0.05) {
          deltaText = "与前一日持平";
          deltaTone = "flat";
        } else {
          deltaText =
            "较前一日 " +
            (percent > 0 ? "+" : "") +
            percent.toFixed(1) +
            "%";
          deltaTone = percent > 0 ? "up" : "down";
        }
      }
    }

    el.heroDelta.textContent = deltaText;
    el.heroDelta.className = "delta-chip is-" + deltaTone;
    el.heroAccounts.textContent = String(model.accounts.length);
    el.heroRange.textContent =
      formatShortDate(model.firstDate) + " – " + formatShortDate(model.latestDate);

    el.metricAvg.textContent = formatCompact(model.dailyAvg);
    el.metricPeak.textContent = formatCompact(model.peak ? model.peak.total : 0);
    el.metricPeakDate.textContent = model.peak
      ? "出现在 " + formatShortDate(model.peak.date)
      : "尚无记录";
    el.metricDays.textContent = String(model.dates.length);
  }

  function populateAccountSelect() {
    const model = state.model;
    const accounts = model ? model.accounts : [];

    if (
      state.account !== "all" &&
      !accounts.some(function (account) {
        return account.name === state.account;
      })
    ) {
      state.account = "all";
    }

    el.accountFilter.innerHTML =
      '<option value="all">全部账号</option>' +
      accounts
        .map(function (account) {
          return (
            '<option value="' +
            escapeHtml(account.name) +
            '">' +
            escapeHtml(account.name) +
            "</option>"
          );
        })
        .join("");

    el.accountFilter.value = state.account;
    el.accountFilter.disabled = accounts.length === 0;
  }

  function renderAccounts() {
    const model = state.model;
    if (!model) {
      el.accountGrid.innerHTML = "";
      return;
    }

    el.accountGrid.innerHTML = model.cards
      .map(function (account, index) {
        const active = state.account === account.name;
        const latest = account.latest;
        const latestValue = latest ? formatCompact(latest.tokens) : "—";
        const totalValue = formatCompact(account.total);
        const ariaLabel =
          "查看账号 " +
          account.name +
          " 的走势；累计消耗 " +
          totalValue +
          "；最新一日 " +
          latestValue;

        return (
          '<button type="button" class="account-card' +
          (active ? " is-active" : "") +
          '" data-account="' +
          escapeHtml(account.name) +
          '" style="--account-color:' +
          account.color +
          '" aria-pressed="' +
          String(active) +
          '" aria-label="' +
          escapeHtml(ariaLabel) +
          '">' +
          '<span class="account-head">' +
          '<span class="account-rank">' +
          pad2(index + 1) +
          "</span>" +
          '<span class="account-dot" aria-hidden="true"></span>' +
          '<span class="account-name" title="' +
          escapeHtml(account.name) +
          '">' +
          escapeHtml(account.name) +
          "</span>" +
          '<span class="account-arrow" aria-hidden="true">↗</span>' +
          "</span>" +
          '<span class="account-caption">累计消耗</span>' +
          '<span class="account-value-row">' +
          '<span class="account-value">' +
          totalValue +
          "</span>" +
          "</span>" +
          '<span class="account-spark" aria-hidden="true">' +
          sparkline(account.values, account.color) +
          "</span>" +
          '<span class="account-meta">' +
          "<span>最新一日 <b>" +
          latestValue +
          "</b></span>" +
          "<span>占累计 <b>" +
          formatShare(account.share) +
          "</b></span>" +
          "</span>" +
          "</button>"
        );
      })
      .join("");
  }

  function renderModels() {
    const model = state.model;
    if (!model) {
      return;
    }

    const cards = model.modelCards || [];
    el.modelTotal.textContent = formatCompact(model.grandTotal);

    if (!cards.length) {
      el.modelShareBar.innerHTML = "";
      el.modelLeadText.textContent = "还没有模型拆分记录。";
      el.modelList.innerHTML = '<div class="model-list-empty">等待模型记录</div>';
      updateModelSelection();
      return;
    }

    if (model.grandTotal > 0) {
      const top = cards[0];
      el.modelLeadText.textContent =
        "最大：" + top.name + " · 占 " + formatShare(top.share);
      el.modelShareBar.innerHTML = cards
        .map(function (card) {
          const share = card.total > 0 ? (card.total / model.grandTotal) * 100 : 0;
          if (share <= 0) {
            return "";
          }
          return (
            '<i style="width:' +
            share.toFixed(3) +
            "%;background:" +
            card.color +
            '"></i>'
          );
        })
        .join("");
    } else {
      el.modelLeadText.textContent = "还没有模型消耗记录。";
      el.modelShareBar.innerHTML = "";
    }

    el.modelList.innerHTML = cards
      .map(function (card) {
        const active = state.modelFilter === card.name;
        const share = Math.max(0, Math.min(100, card.share));
        const ariaLabel =
          "只看模型 " +
          card.name +
          "；累计消耗 " +
          formatCompact(card.total) +
          "；占 " +
          formatShare(card.share);
        return (
          '<button type="button" class="model-row' +
          (active ? " is-active" : "") +
          '" data-model="' +
          escapeHtml(card.name) +
          '" aria-pressed="' +
          String(active) +
          '" aria-label="' +
          escapeHtml(ariaLabel) +
          '">' +
          '<span class="model-row-head">' +
          '<span class="model-row-name">' +
          '<i style="background:' +
          card.color +
          '" aria-hidden="true"></i>' +
          '<span title="' +
          escapeHtml(card.name) +
          '">' +
          escapeHtml(card.name) +
          "</span>" +
          "</span>" +
          '<span class="model-row-value">' +
          formatCompact(card.total) +
          "</span>" +
          "</span>" +
          '<span class="model-row-bar" aria-hidden="true"><i style="width:' +
          share.toFixed(2) +
          "%;background:" +
          card.color +
          '"></i></span>' +
          '<span class="model-row-meta">' +
          "<span>占全部 " +
          formatShare(card.share) +
          "</span>" +
          "<span>有消耗 " +
          card.days +
          " 天</span>" +
          "</span>" +
          "</button>"
        );
      })
      .join("");
    updateModelSelection();
  }

  function sparkline(values, color) {
    const width = 140;
    const height = 30;
    const padX = 2;
    const padY = 4;
    const validValues = values.filter(function (value) {
      return value !== null && value !== undefined;
    });

    if (!validValues.length) {
      return (
        '<svg viewBox="0 0 ' +
        width +
        " " +
        height +
        '" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
        '<path d="M ' +
        padX +
        " " +
        height / 2 +
        " H " +
        (width - padX) +
        '" fill="none" stroke="rgba(23,22,17,.22)" stroke-width="1" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>' +
        "</svg>"
      );
    }

    const maxValue = Math.max.apply(null, validValues.concat([1]));
    const stepX = values.length > 1 ? (width - padX * 2) / (values.length - 1) : 0;
    const segments = [];
    let currentSegment = [];

    values.forEach(function (value, index) {
      if (value === null || value === undefined) {
        if (currentSegment.length) {
          segments.push(currentSegment);
          currentSegment = [];
        }
        return;
      }
      currentSegment.push({
        x: padX + stepX * index,
        y: height - padY - (value / maxValue) * (height - padY * 2)
      });
    });

    if (currentSegment.length) {
      segments.push(currentSegment);
    }

    const path = segments
      .map(function (segment) {
        return segment
          .map(function (point, pointIndex) {
            return (
              (pointIndex === 0 ? "M" : "L") +
              point.x.toFixed(1) +
              " " +
              point.y.toFixed(1)
            );
          })
          .join(" ");
      })
      .join(" ");

    let lastIndex = -1;
    for (let index = values.length - 1; index >= 0; index -= 1) {
      if (values[index] !== null && values[index] !== undefined) {
        lastIndex = index;
        break;
      }
    }

    let lastDot = "";
    if (lastIndex >= 0) {
      const lastX = padX + stepX * lastIndex;
      const lastY =
        height - padY - (values[lastIndex] / maxValue) * (height - padY * 2);
      lastDot =
        '<circle cx="' +
        lastX.toFixed(1) +
        '" cy="' +
        lastY.toFixed(1) +
        '" r="2.2" fill="' +
        color +
        '"/>';
    }

    return (
      '<svg viewBox="0 0 ' +
      width +
      " " +
      height +
      '" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<path d="' +
      path +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      lastDot +
      "</svg>"
    );
  }

  function renderLedger() {
    const model = state.model;
    if (!model) {
      return;
    }

    const query = state.query.trim().toLowerCase();
    const groups = getLedgerGroups(query);
    const visibleGroups =
      !query && !state.ledgerExpanded ? groups.slice(0, LEDGER_PAGE_SIZE) : groups;
    const entryCount = groups.reduce(function (sum, group) {
      return sum + group.records.length;
    }, 0);

    el.ledgerCount.textContent = query
      ? "找到 " + entryCount + " 条记录 · " + groups.length + " 天"
      : model.dates.length + " 个记录日 · " + model.records.length + " 条记录";

    const hasMore = !query && groups.length > LEDGER_PAGE_SIZE;
    el.ledgerMore.hidden = !hasMore;
    if (hasMore) {
      el.ledgerMore.textContent = state.ledgerExpanded
        ? "收起明细"
        : "展开全部 " + groups.length + " 天";
      el.ledgerMore.setAttribute("aria-expanded", String(state.ledgerExpanded));
    }

    if (!visibleGroups.length) {
      el.ledgerList.innerHTML =
        '<div class="ledger-empty">' +
        (state.hideZero
          ? "没有找到匹配的非零记录。取消勾选「隐藏 0 消耗」可查看全部。"
          : "没有找到匹配的日期或账号。换个关键词试试。") +
        "</div>";
      return;
    }

    el.ledgerList.innerHTML = visibleGroups.map(renderLedgerDay).join("");
  }

  function getLedgerGroups(query) {
    const groups = [];
    state.model.dailyGroups.forEach(function (day) {
      const dateMatches =
        Boolean(query) && ledgerDateSearchText(day.date).indexOf(query) !== -1;
      const dayHasRecords = day.records.length > 0;
      let records;

      if (!query) {
        records = day.records;
      } else if (dateMatches) {
        records = day.records;
      } else {
        records = day.records.filter(function (record) {
          return record.account.toLowerCase().indexOf(query) !== -1;
        });
      }

      if (state.hideZero) {
        records = records.filter(function (record) {
          return record.tokens > 0;
        });
      }

      if (records.length) {
        groups.push({
          date: day.date,
          total: day.total,
          records: records
        });
      } else if (state.hideZero && dayHasRecords && (!query || dateMatches)) {
        groups.push({
          date: day.date,
          total: day.total,
          records: [],
          zeroOnly: true
        });
      }
    });
    return groups;
  }

  function renderLedgerDay(day) {
    const date = parseDate(day.date);
    const dateLabel =
      date.getFullYear() + " / " + pad2(date.getMonth() + 1);
    const weekday = weekdayCN(day.date);
    const dayNumber = pad2(date.getDate());

    const entries = day.records.length
      ? day.records
          .map(function (record) {
            const color = state.model.accountColors.get(record.account) || "#7624f4";
            const share = day.total > 0 ? (record.tokens / day.total) * 100 : 0;
            return (
              '<div class="ledger-entry' +
              (record.tokens === 0 ? " is-zero" : "") +
              '">' +
              '<span class="ledger-account">' +
              '<i class="ledger-dot" style="background:' +
              color +
              '" aria-hidden="true"></i>' +
              '<span class="ledger-account-name" title="' +
              escapeHtml(record.account) +
              '">' +
              escapeHtml(record.account) +
              "</span>" +
              "</span>" +
              '<span class="ledger-track" aria-hidden="true">' +
              '<i style="width:' +
              Math.min(100, Math.max(0, share)).toFixed(1) +
              "%;background:" +
              color +
              '"></i>' +
              "</span>" +
              '<span class="ledger-entry-value">' +
              formatCompact(record.tokens) +
              "</span>" +
              "</div>"
            );
          })
          .join("")
      : '<div class="ledger-empty-row">当日仅 0 消耗</div>';

    return (
      '<article class="ledger-day">' +
      '<div class="ledger-date">' +
      '<span class="ledger-weekday">' +
      weekday +
      "</span>" +
      '<span class="ledger-daynum">' +
      dayNumber +
      "</span>" +
      '<span class="ledger-month">' +
      dateLabel +
      "</span>" +
      "</div>" +
      '<div class="ledger-entries">' +
      entries +
      "</div>" +
      '<div class="ledger-total">' +
      "<span>当日合计</span>" +
      "<strong>" +
      formatCompact(day.total) +
      "</strong>" +
      "</div>" +
      "</article>"
    );
  }

  function updateFooter() {
    const model = state.model;
    if (!model || !model.records.length) {
      el.footerUpdated.textContent = "等待第一张截图";
      return;
    }

    const stamp = formatStamp(model.meta.updatedAt);
    el.footerUpdated.textContent = stamp
      ? "最后更新 " + stamp
      : "已记录 " + model.records.length + " 条";
  }

  /* ---------- chart ---------- */

  function refreshChart() {
    hideChartTooltip();
    syncRangeButtons();

    if (state.model) {
      el.accountFilter.value = state.account;
    }

    if (!state.model) {
      el.chartScroll.hidden = true;
      el.chartEmpty.hidden = false;
      el.chartLegend.innerHTML = "";
      if (chartInstances.account) {
        chartInstances.account.chart = null;
      }

      if (state.loadState === "error") {
        el.chartSummary.textContent = "等待数据";
        el.chartEmptyTitle.textContent = "数据读取失败";
        el.chartEmptyText.textContent =
          "确认网络连接正常。恢复后这个页面会自动重试，不需要手动刷新。";
      } else {
        el.chartSummary.textContent = "等待数据";
        el.chartEmptyTitle.textContent = "正在读取记录…";
        el.chartEmptyText.textContent = "台账加载后，这里会出现每天的消耗走势。";
      }
      return;
    }

    const chart = getChartData();
    const total = chart.days.reduce(function (sum, day) {
      return sum + day.total;
    }, 0);

    if (!chart.days.length) {
      el.chartScroll.hidden = true;
      el.chartEmpty.hidden = false;
      el.chartLegend.innerHTML = "";
      el.trendChart.innerHTML = "";
      if (chartInstances.account) {
        chartInstances.account.chart = null;
      }

      if (!state.model.records.length) {
        el.chartSummary.textContent = "等待第一条记录";
        el.chartEmptyTitle.textContent = "还没有可画的走势";
        el.chartEmptyText.textContent =
          "第一张截图录入后，这里会自动生成每天的柱状趋势。";
      } else {
        el.chartSummary.textContent = "当前筛选下没有记录";
        el.chartEmptyTitle.textContent = "这个范围还没有记录";
        el.chartEmptyText.textContent =
          "换一个时间范围或账号，或者把新的截图发来。";
      }
      return;
    }

    el.chartEmpty.hidden = true;
    el.chartScroll.hidden = false;

    el.chartLegend.innerHTML = chart.series
      .map(function (account) {
        return (
          '<span class="legend-item">' +
          '<span class="legend-dot" style="background:' +
          account.color +
          '" aria-hidden="true"></span>' +
          '<span class="legend-name">' +
          escapeHtml(account.name) +
          "</span>" +
          "</span>"
        );
      })
      .join("");

    el.chartSummary.textContent =
      chart.days.length + " 个记录日 · 合计 " + formatCompact(total);

    const scope = state.account === "all" ? "全部账号" : state.account;
    drawChart(chartInstances.account, chart, {
      scope: scope,
      ariaPrefix: "日 Token 消耗走势"
    });
  }

  function refreshModelChart() {
    hideChartTooltip();
    syncModelRangeButtons();

    if (!state.model) {
      if (el.modelChartScroll) {
        el.modelChartScroll.hidden = true;
      }
      if (el.modelChartEmpty) {
        el.modelChartEmpty.hidden = false;
      }
      el.modelChartLegend.innerHTML = "";
      el.modelChartSummary.textContent = "等待数据";
      if (chartInstances.model) {
        chartInstances.model.chart = null;
      }
      return;
    }

    const chart = getModelChartData();
    const total = chart.days.reduce(function (sum, day) {
      return sum + day.total;
    }, 0);

    if (!chart.series.length) {
      el.modelChartScroll.hidden = true;
      el.modelChartEmpty.hidden = false;
      el.modelChartLegend.innerHTML = "";
      el.modelChartSummary.textContent = "当前筛选下没有模型记录";
      el.modelChartEmptyTitle.textContent =
        state.modelFilter !== "all" ? "这个范围里没有该模型的消耗" : "还没有可画的模型走势";
      el.modelChartEmptyText.textContent =
        state.modelFilter !== "all"
          ? "换一个时间范围，或者点「看全部模型」。"
          : "模型拆分会随截图录入，这里会自动出现每天的走势。";
      el.modelTrendChart.innerHTML = "";
      if (chartInstances.model) {
        chartInstances.model.chart = null;
      }
      return;
    }

    el.modelChartEmpty.hidden = true;
    el.modelChartScroll.hidden = false;

    el.modelChartLegend.innerHTML = chart.series
      .map(function (series) {
        return (
          '<span class="legend-item" title="' +
          escapeHtml(series.name) +
          '">' +
          '<span class="legend-dot" style="background:' +
          series.color +
          '" aria-hidden="true"></span>' +
          '<span class="legend-name">' +
          escapeHtml(shortModelName(series.name)) +
          "</span>" +
          "</span>"
        );
      })
      .join("");

    el.modelChartSummary.textContent =
      chart.days.length +
      " 个记录日 · " +
      (state.modelFilter === "all"
        ? chart.series.length + " 个模型"
        : "只看 " + shortModelName(state.modelFilter)) +
      " · 合计 " +
      formatCompact(total);

    const scope = state.modelFilter === "all" ? "全部模型" : shortModelName(state.modelFilter);
    drawChart(chartInstances.model, chart, {
      scope: scope,
      ariaPrefix: "模型日 Token 消耗走势"
    });
  }

  function getModelChartData() {
    if (!state.model) {
      return { days: [], series: [], total: 0 };
    }

    const model = state.model;
    let cutoff = null;
    if (state.modelRange !== "all" && model.latestDateObj) {
      cutoff = toISODate(addDays(model.latestDateObj, -(Number(state.modelRange) - 1)));
    }

    const records = model.records.filter(function (record) {
      return !cutoff || record.date >= cutoff;
    });
    if (!records.length) {
      return { days: [], series: [], total: 0 };
    }

    const dates = Array.from(
      new Set(
        records.map(function (record) {
          return record.date;
        })
      )
    ).sort();
    const byDate = new Map();
    const rangeTotals = new Map();

    records.forEach(function (record) {
      const breakdown = record.models || {};
      if (!byDate.has(record.date)) {
        byDate.set(record.date, new Map());
      }
      const dayMap = byDate.get(record.date);
      Object.keys(breakdown).forEach(function (name) {
        const value = breakdown[name] || 0;
        if (!(value > 0)) {
          return;
        }
        dayMap.set(name, (dayMap.get(name) || 0) + value);
        rangeTotals.set(name, (rangeTotals.get(name) || 0) + value);
      });
    });

    let series;
    if (state.modelFilter === "all") {
      series = model.models.filter(function (modelInfo) {
        return (rangeTotals.get(modelInfo.name) || 0) > 0;
      });
    } else {
      const selected = model.models.find(function (modelInfo) {
        return modelInfo.name === state.modelFilter;
      });
      series =
        selected && (rangeTotals.get(selected.name) || 0) > 0 ? [selected] : [];
    }

    if (!series.length) {
      return { days: [], series: [], total: 0 };
    }

    const days = dates.map(function (date) {
      const dayMap = byDate.get(date);
      const items = [];
      let total = 0;

      series.forEach(function (modelInfo) {
        const value = (dayMap && dayMap.get(modelInfo.name)) || 0;
        if (value > 0) {
          items.push({
            name: modelInfo.name,
            color: modelInfo.color,
            value: value
          });
        }
        total += value;
      });

      return { date: date, total: total, items: items };
    });

    return {
      days: days,
      series: series,
      total: days.reduce(function (sum, day) {
        return sum + day.total;
      }, 0)
    };
  }

  function getChartData() {
    if (!state.model) {
      return { days: [], series: [], total: 0 };
    }

    const model = state.model;
    let cutoff = null;
    if (state.range !== "all" && model.latestDateObj) {
      cutoff = toISODate(addDays(model.latestDateObj, -(Number(state.range) - 1)));
    }

    const records = model.records.filter(function (record) {
      if (state.account !== "all" && record.account !== state.account) {
        return false;
      }
      if (cutoff && record.date < cutoff) {
        return false;
      }
      return true;
    });

    if (!records.length) {
      return { days: [], series: [], total: 0 };
    }

    const byDate = new Map();
    const accountTotals = new Map();

    records.forEach(function (record) {
      if (!byDate.has(record.date)) {
        byDate.set(record.date, new Map());
      }
      byDate.get(record.date).set(record.account, record.tokens);
      accountTotals.set(record.account, (accountTotals.get(record.account) || 0) + record.tokens);
    });

    const series = model.accounts.filter(function (account) {
      return (accountTotals.get(account.name) || 0) > 0;
    });
    const dates = Array.from(byDate.keys()).sort();
    const relevantAccounts =
      state.account === "all"
        ? model.accounts
        : model.accounts.filter(function (account) {
            return account.name === state.account;
          });

    const days = dates.map(function (date) {
      const dayData = byDate.get(date);
      const items = [];
      let total = 0;

      relevantAccounts.forEach(function (account) {
        const value = dayData.get(account.name) || 0;
        if (value > 0) {
          items.push({
            name: account.name,
            color: account.color,
            value: value
          });
        }
        total += value;
      });

      return {
        date: date,
        total: total,
        items: items
      };
    });

    return {
      days: days,
      series: series,
      total: days.reduce(function (sum, day) {
        return sum + day.total;
      }, 0)
    };
  }

  function drawChart(instance, chart, options) {
    const svg = instance.svg;
    const scrollEl = instance.scroll;
    const compact = window.innerWidth <= 620;
    const days = chart.days;
    const dayCount = days.length;

    const left = compact ? 52 : 66;
    const right = compact ? 10 : 20;
    const top = compact ? 22 : 28;
    const bottomPad = compact ? 48 : 52;
    const height = compact ? 320 : 376;
    const minStep = compact ? 19 : 38;
    const containerWidth = Math.max(scrollEl.clientWidth || 0, 320);
    const plotWidth = Math.max(containerWidth - left - right, dayCount * minStep);
    const width = left + right + plotWidth;
    const plotHeight = height - top - bottomPad;
    const plotBottom = top + plotHeight;
    const slot = plotWidth / dayCount;
    const barWidth = Math.min(56, Math.max(10, slot * 0.46));

    const rawMax = days.reduce(function (max, day) {
      return Math.max(max, day.total);
    }, 0);
    const niceMax = niceCeil(Math.max(rawMax, 4), 4);
    const total = days.reduce(function (sum, day) {
      return sum + day.total;
    }, 0);

    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.style.width = width + "px";
    svg.style.height = height + "px";

    const scope = options.scope || "全部";
    svg.setAttribute(
      "aria-label",
      (options.ariaPrefix || "日 Token 消耗走势") +
        "，" +
        scope +
        "，" +
        dayCount +
        " 个记录日，合计 " +
        formatCompact(total) +
        "。可用 Tab 逐日查看。"
    );

    const parts = [];
    const gridTop = top;
    const gridLeft = left;
    const gridRight = width - right;

    parts.push('<g aria-hidden="true">');
    for (let tick = 0; tick <= 4; tick += 1) {
      const value = (niceMax / 4) * tick;
      const y = plotBottom - (value / niceMax) * plotHeight;
      const isBase = tick === 0;
      parts.push(
        '<line x1="' +
          gridLeft +
          '" y1="' +
          y.toFixed(2) +
          '" x2="' +
          gridRight +
          '" y2="' +
          y.toFixed(2) +
          '" stroke="' +
          (isBase ? "rgba(15,17,21,.16)" : "rgba(15,17,21,.07)") +
          '" stroke-width="1"' +
          (isBase ? "" : ' stroke-dasharray="2 7"') +
          "/>"
      );
      parts.push(
        '<text x="' +
          (left - 12) +
          '" y="' +
          (y + 4).toFixed(2) +
          '" text-anchor="end" fill="rgba(15,17,21,' +
          (tick === 0 ? ".52" : ".44") +
          ')" font-size="10.5">' +
          formatCompact(value) +
          "</text>"
      );
    }
    parts.push("</g>");

    parts.push(
      '<rect class="chart-hover-band" x="' +
        left +
        '" y="' +
        gridTop +
        '" width="' +
        slot.toFixed(2) +
        '" height="' +
        plotHeight +
        '" fill="rgba(118,36,244,.065)" pointer-events="none"/>'
    );

    const yFor = function (value) {
      return plotBottom - (value / niceMax) * plotHeight;
    };

    parts.push('<g aria-hidden="true">');
    days.forEach(function (day, dayIndex) {
      const centerX = left + slot * (dayIndex + 0.5);
      const x = centerX - barWidth / 2;
      let cumulative = 0;

      day.items.forEach(function (item) {
        const segmentHeight = (item.value / niceMax) * plotHeight;
        if (segmentHeight <= 0) {
          return;
        }
        const y = plotBottom - cumulative - segmentHeight;
        const radius = Math.min(3, segmentHeight / 2, barWidth / 2);
        parts.push(
          '<rect x="' +
            x.toFixed(2) +
            '" y="' +
            y.toFixed(2) +
            '" width="' +
            barWidth.toFixed(2) +
            '" height="' +
            segmentHeight.toFixed(2) +
            '" rx="' +
            radius.toFixed(2) +
            '" fill="' +
            item.color +
            '" fill-opacity=".97"/>'
        );
        cumulative += segmentHeight;
      });
    });
    parts.push("</g>");

    parts.push('<g aria-hidden="true">');
    const points = days.map(function (day, dayIndex) {
      return {
        x: left + slot * (dayIndex + 0.5),
        y: yFor(day.total)
      };
    });

    if (points.length > 1) {
      parts.push(
        '<path d="' +
          points
            .map(function (point, index) {
              return (
                (index === 0 ? "M" : "L") +
                point.x.toFixed(2) +
                " " +
                point.y.toFixed(2)
              );
            })
            .join(" ") +
          '" fill="none" stroke="#7624f4" stroke-opacity=".52" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>'
      );
    }

    const lastPoint = points[points.length - 1];
    parts.push(
      '<circle cx="' +
        lastPoint.x.toFixed(2) +
        '" cy="' +
        lastPoint.y.toFixed(2) +
        '" r="' +
        (compact ? 5.5 : 6.5) +
        '" fill="#7624f4" fill-opacity=".16"/>'
    );
    parts.push(
      '<circle cx="' +
        lastPoint.x.toFixed(2) +
        '" cy="' +
        lastPoint.y.toFixed(2) +
        '" r="' +
        (compact ? 3 : 3.5) +
        '" fill="#7624f4" stroke="#ffffff" stroke-width="2"/>'
    );
    parts.push("</g>");

    const maxLabels = Math.max(2, Math.floor(plotWidth / (compact ? 56 : 52)));
    const labelIndices = pickLabelIndices(dayCount, maxLabels);
    parts.push('<g aria-hidden="true">');
    labelIndices.forEach(function (index) {
      const day = days[index];
      const x = left + slot * (index + 0.5);
      const isLast = index === dayCount - 1;
      parts.push(
        '<text x="' +
          x.toFixed(2) +
          '" y="' +
          (height - 17) +
          '" text-anchor="middle" fill="' +
          (isLast ? "#7624f4" : "rgba(15,17,21,.46)") +
          '" font-size="10.5"' +
          (isLast ? ' font-weight="600"' : "") +
          ">" +
          formatAxisDate(day.date) +
          "</text>"
      );
    });
    parts.push("</g>");

    days.forEach(function (day, index) {
      const ariaLabel =
        formatDateCN(day.date) +
        "，合计 " +
        formatCompact(day.total) +
        (day.items.length
          ? "；" +
            day.items
              .map(function (item) {
                return item.name + " " + formatCompact(item.value);
              })
              .join("，")
          : "；当日没有 Token 消耗");
      const x = left + slot * index;

      parts.push(
        '<rect class="c-hit" x="' +
          x.toFixed(2) +
          '" y="' +
          gridTop +
          '" width="' +
          slot.toFixed(2) +
          '" height="' +
          plotHeight +
          '" fill="transparent" pointer-events="all" tabindex="0" role="img" aria-label="' +
          escapeHtml(ariaLabel) +
          '" data-index="' +
          index +
          '"/>'
      );
    });

    svg.innerHTML = parts.join("");

    instance.chart = {
      days: days,
      geometry: {
        left: left,
        slot: slot,
        top: gridTop,
        height: plotHeight
      }
    };

    if (scrollEl.scrollWidth > scrollEl.clientWidth) {
      scrollEl.scrollLeft = scrollEl.scrollWidth;
    }
  }

  function handleChartPointer(key, event) {
    const hit = event.target.closest ? event.target.closest(".c-hit") : null;
    if (!hit) {
      hideChartTooltip();
      return;
    }
    showChartTooltip(key, Number(hit.dataset.index), event.clientX, event.clientY);
  }

  function showChartTooltip(key, index, clientX, clientY) {
    const instance = chartInstances[key];
    if (
      !instance ||
      !instance.chart ||
      !Number.isInteger(index) ||
      !instance.chart.days[index]
    ) {
      return;
    }

    if (activeChartKey && activeChartKey !== key) {
      hideChartTooltip();
    }

    const day = instance.chart.days[index];
    const date = parseDate(day.date);
    const rows = day.items.length
      ? day.items
          .map(function (item) {
            return (
              '<div class="tt-row">' +
              '<span class="tt-dot" style="background:' +
              item.color +
              '"></span>' +
              '<span class="tt-name">' +
              escapeHtml(item.name) +
              "</span>" +
              '<span class="tt-val">' +
              formatCompact(item.value) +
              "</span>" +
              "</div>"
            );
          })
          .join("")
      : '<div class="tt-empty">当日没有 Token 消耗</div>';

    el.chartTooltip.innerHTML =
      '<div class="tt-date">' +
      date.getFullYear() +
      "年" +
      (date.getMonth() + 1) +
      "月" +
      date.getDate() +
      "日" +
      "<small>" +
      weekdayCN(day.date) +
      "</small>" +
      "</div>" +
      '<div class="tt-rows">' +
      rows +
      "</div>" +
      '<div class="tt-total"><span>当日合计</span><strong>' +
      formatCompact(day.total) +
      "</strong></div>";

    el.chartTooltip.classList.add("is-visible");
    activeChartKey = key;

    const tooltipRect = el.chartTooltip.getBoundingClientRect();
    let left = clientX + 16;
    let top = clientY + 18;

    if (left + tooltipRect.width > window.innerWidth - 12) {
      left = clientX - tooltipRect.width - 16;
    }
    if (left < 12) {
      left = 12;
    }
    if (top + tooltipRect.height > window.innerHeight - 12) {
      top = clientY - tooltipRect.height - 16;
    }
    if (top < 12) {
      top = 12;
    }

    el.chartTooltip.style.left = Math.round(left) + "px";
    el.chartTooltip.style.top = Math.round(top) + "px";

    if (instance.chart.geometry) {
      const band = instance.svg.querySelector(".chart-hover-band");
      if (band) {
        band.setAttribute(
          "x",
          (instance.chart.geometry.left + instance.chart.geometry.slot * index).toFixed(2)
        );
        band.classList.add("is-visible");
      }
    }
  }

  function hideChartTooltip() {
    if (el.chartTooltip) {
      el.chartTooltip.classList.remove("is-visible");
    }
    Object.keys(chartInstances).forEach(function (key) {
      const instance = chartInstances[key];
      if (!instance || !instance.svg) {
        return;
      }
      const band = instance.svg.querySelector(".chart-hover-band");
      if (band) {
        band.classList.remove("is-visible");
      }
    });
    activeChartKey = null;
  }

  /* ---------- controls and navigation ---------- */

  function syncRangeButtons() {
    el.rangeButtons.forEach(function (button) {
      const active = button.dataset.range === state.range;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function syncModelRangeButtons() {
    el.modelRangeButtons.forEach(function (button) {
      const active = button.dataset.modelRange === state.modelRange;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function updateAccountSelection() {
    el.accountFilter.value = state.account;
    Array.prototype.forEach.call(el.accountGrid.querySelectorAll(".account-card"), function (card) {
      const active = card.dataset.account === state.account;
      card.classList.toggle("is-active", active);
      card.setAttribute("aria-pressed", String(active));
    });
  }

  function updateModelSelection() {
    if (state.model && state.modelFilter !== "all") {
      const exists = (state.model.modelCards || []).some(function (modelCard) {
        return modelCard.name === state.modelFilter;
      });
      if (!exists) {
        state.modelFilter = "all";
      }
    }

    if (el.modelList) {
      Array.prototype.forEach.call(
        el.modelList.querySelectorAll(".model-row"),
        function (row) {
          const active = row.dataset.model === state.modelFilter;
          row.classList.toggle("is-active", active);
          row.setAttribute("aria-pressed", String(active));
        }
      );
    }
    if (el.modelReset) {
      el.modelReset.hidden = !state.model || state.modelFilter === "all";
    }
  }

  function scrollToTrend() {
    if (!el.trend) {
      return;
    }
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.trend.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start"
    });
  }

  function setStatus(mode, text) {
    el.syncStatus.dataset.state = mode;
    el.syncText.textContent = text;
  }

  function initScrollSpy() {
    scheduleActiveNavUpdate();
  }

  function scheduleActiveNavUpdate() {
    if (activeNavFrame) {
      return;
    }
    activeNavFrame = window.requestAnimationFrame(function () {
      activeNavFrame = 0;
      updateActiveNav();
    });
  }

  function updateActiveNav() {
    const order = ["overview", "trend", "models", "accounts", "ledger"];
    let current = "overview";
    let lastVisible = "overview";

    order.forEach(function (id) {
      const section = document.getElementById(id);
      if (!section || section.hidden) {
        return;
      }
      lastVisible = id;
      if (section.getBoundingClientRect().top <= 160) {
        current = id;
      }
    });

    const pageIsScrollable =
      document.documentElement.scrollHeight > window.innerHeight + 4;

    if (
      pageIsScrollable &&
      window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 4
    ) {
      current = lastVisible;
    }

    setActiveNav(current);
  }

  function setActiveNav(sectionId) {
    el.navLinks.forEach(function (link) {
      const active = link.dataset.section === sectionId && !link.hidden;
      link.classList.toggle("is-active", active);
      if (active) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  /* ---------- formatting helpers ---------- */

  function niceCeil(value, intervals) {
    if (!(value > 0)) {
      return intervals;
    }
    const rough = value / intervals;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
    const fraction = rough / magnitude;
    let step = 10;
    if (fraction <= 1) {
      step = 1;
    } else if (fraction <= 2) {
      step = 2;
    } else if (fraction <= 2.5) {
      step = 2.5;
    } else if (fraction <= 5) {
      step = 5;
    }
    return step * magnitude * intervals;
  }

  function pickLabelIndices(count, maxLabels) {
    if (count <= maxLabels) {
      return Array.from({ length: count }, function (_, index) {
        return index;
      });
    }

    const step = Math.ceil(count / maxLabels);
    const indices = [];
    for (let index = 0; index < count; index += step) {
      indices.push(index);
    }

    const lastIndex = count - 1;
    if (indices[indices.length - 1] !== lastIndex) {
      if (lastIndex - indices[indices.length - 1] < step * 0.65) {
        indices[indices.length - 1] = lastIndex;
      } else {
        indices.push(lastIndex);
      }
    }
    return indices;
  }

  function shortModelName(name) {
    return String(name).replace(/^dreamina-/, "");
  }

  function formatCompact(value) {
    const number = Number(value) || 0;
    const absolute = Math.abs(number);
    if (absolute >= 100000000) {
      return trimFixed(number / 100000000, 2) + "亿";
    }
    if (absolute >= 10000) {
      return trimFixed(number / 10000, 1) + "万";
    }
    return Math.round(number).toLocaleString("en-US");
  }

  function formatHero(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return { value: "—", unit: "", long: false };
    }
    if (number >= 100000000) {
      return { value: trimFixed(number / 100000000, 2), unit: "亿", long: false };
    }
    if (number >= 10000) {
      return { value: trimFixed(number / 10000, 1), unit: "万", long: false };
    }
    return {
      value: Math.round(number).toLocaleString("en-US"),
      unit: "Tokens",
      long: true
    };
  }

  function formatShare(value) {
    if (!Number.isFinite(value) || value <= 0) {
      return "0%";
    }
    return (value >= 10 ? Math.round(value) : trimFixed(value, 1)) + "%";
  }

  function trimFixed(value, digits) {
    const fixed = value.toFixed(digits);
    return fixed.indexOf(".") === -1
      ? fixed
      : fixed.replace(/0+$/, "").replace(/\.$/, "");
  }

  function formatStamp(value) {
    if (!value) {
      return "";
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return (
      date.getFullYear() +
      "." +
      pad2(date.getMonth() + 1) +
      "." +
      pad2(date.getDate()) +
      " " +
      pad2(date.getHours()) +
      ":" +
      pad2(date.getMinutes())
    );
  }

  function formatShortDate(dateString) {
    const date = parseDate(dateString);
    return pad2(date.getMonth() + 1) + "." + pad2(date.getDate());
  }

  function formatAxisDate(dateString) {
    return formatShortDate(dateString);
  }

  function formatDateCN(dateString) {
    const date = parseDate(dateString);
    return (
      date.getFullYear() +
      "年" +
      (date.getMonth() + 1) +
      "月" +
      date.getDate() +
      "日"
    );
  }

  function ledgerDateSearchText(dateString) {
    const date = parseDate(dateString);
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const monthPadded = pad2(month);
    const dayPadded = pad2(day);
    return [
      dateString,
      date.getFullYear() + "年" + month + "月" + day + "日",
      month + "月" + day + "日",
      monthPadded + "/" + dayPadded,
      monthPadded + "." + dayPadded,
      monthPadded + "-" + dayPadded,
      date.getFullYear() + monthPadded + dayPadded
    ]
      .join(" ")
      .toLowerCase();
  }

  function weekdayCN(dateString) {
    return WEEKDAYS[parseDate(dateString).getDay()];
  }

  function parseDate(dateString) {
    const parts = String(dateString).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const parts = value.split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return (
      date.getFullYear() === parts[0] &&
      date.getMonth() === parts[1] - 1 &&
      date.getDate() === parts[2]
    );
  }

  function addDays(date, days) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    copy.setDate(copy.getDate() + days);
    return copy;
  }

  function toISODate(date) {
    return (
      date.getFullYear() +
      "-" +
      pad2(date.getMonth() + 1) +
      "-" +
      pad2(date.getDate())
    );
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
})();
