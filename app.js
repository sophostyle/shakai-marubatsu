/* =========================================================
   社会 ○×クイズ - app.js
   問題データは questions.json から読み込みます。
   1問の形式:
     {
       "field": "地理",               // 分野（省略可）
       "unit": "アジア州",            // 単元（省略可）
       "text": "問題文",
       "answer": true,                 // ○なら true、×なら false
       "explanation": "解説"           // 省略可
     }
   ========================================================= */
(() => {
  "use strict";

  /* ---------- DOM参照 ---------- */
  const el = {
    screenStart: document.getElementById("screen-start"),
    screenQuiz: document.getElementById("screen-quiz"),
    screenResult: document.getElementById("screen-result"),

    dataStatus: document.getElementById("data-status"),
    fieldField: document.getElementById("field-field"),
    fieldOptions: document.getElementById("field-options"),
    unitField: document.getElementById("unit-field"),
    unitOptions: document.getElementById("unit-options"),
    countOptions: document.getElementById("count-options"),
    startBtn: document.getElementById("start-btn"),
    startHint: document.getElementById("start-hint"),

    progressText: document.getElementById("progress-text"),
    scoreText: document.getElementById("score-text"),
    progressFill: document.getElementById("progress-fill"),

    promptCategory: document.getElementById("prompt-category"),
    promptDisplay: document.getElementById("prompt-display"),
    choiceRow: document.getElementById("choice-row"),
    feedback: document.getElementById("feedback"),
    explanation: document.getElementById("explanation"),
    nextBtn: document.getElementById("next-btn"),

    scoreFraction: document.getElementById("score-fraction"),
    scoreRate: document.getElementById("score-rate"),
    wrongSection: document.getElementById("wrong-section"),
    wrongList: document.getElementById("wrong-list"),
    reviewBtn: document.getElementById("review-btn"),
    retryBtn: document.getElementById("retry-btn"),
    homeBtn: document.getElementById("home-btn"),
  };

  const ALL = "__all__";

  /* ---------- 状態 ---------- */
  const state = {
    allQuestions: [],
    selectedField: ALL,
    selectedUnit: ALL,
    selectedCount: 10,
    sessionQuestions: [],
    currentIndex: 0,
    correctCount: 0,
    wrongQuestions: [],
    answered: false,
    lastResultWrong: [],
  };

  /* ---------- データ読み込み ---------- */
  async function loadQuestions() {
    try {
      const res = await fetch("questions.json", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("questions.json の形式が不正です");

      const valid = data.filter(
        (q) => q && typeof q.text === "string" && q.text.trim() !== "" && typeof q.answer === "boolean"
      );
      state.allQuestions = valid;

      if (valid.length < 1) {
        showDataError("問題データがありません。questions.json を確認してください。");
        return;
      }
      if (valid.length !== data.length) {
        el.dataStatus.textContent = `注意: questions.json 内に読み込めない項目が ${data.length - valid.length} 件ありました。`;
      }

      renderFieldOptions();
      renderUnitOptions();
      updateStartHint();
      el.startBtn.disabled = false;
    } catch (err) {
      console.error(err);
      showDataError(
        "questions.json を読み込めませんでした。ブラウザで直接 index.html を開いている場合、" +
        "ローカルサーバーやホスティング経由（Vercel等）で開き直してください。"
      );
    }
  }

  function showDataError(message) {
    el.dataStatus.textContent = message;
    el.startHint.textContent = "";
    el.startBtn.disabled = true;
  }

  /* ---------- ユーティリティ ---------- */
  function shuffle(array) {
    const a = array.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // JSONに出てくる順で、重複なしの一覧を作る
  function uniqueInOrder(values) {
    return [...new Set(values.filter((v) => typeof v === "string" && v !== ""))];
  }

  function fieldList() {
    return uniqueInOrder(state.allQuestions.map((q) => q.field));
  }

  function questionsInField() {
    if (state.selectedField === ALL) return state.allQuestions;
    return state.allQuestions.filter((q) => q.field === state.selectedField);
  }

  function unitList() {
    return uniqueInOrder(questionsInField().map((q) => q.unit));
  }

  function poolForCategory() {
    const inField = questionsInField();
    if (state.selectedUnit === ALL) return inField;
    return inField.filter((q) => q.unit === state.selectedUnit);
  }

  function pickSessionQuestions(count) {
    const pool = shuffle(poolForCategory());
    if (count === "all") return pool;
    return pool.slice(0, Math.min(count, pool.length));
  }

  function markOf(answer) {
    return answer ? "○" : "×";
  }

  /* ---------- 画面遷移・レンダリング ---------- */
  function showScreen(name) {
    el.screenStart.classList.toggle("hidden", name !== "start");
    el.screenQuiz.classList.toggle("hidden", name !== "quiz");
    el.screenResult.classList.toggle("hidden", name !== "result");
    window.scrollTo(0, 0);
  }

  // 選択肢ボタンを並べる。選べるものが1つ以下なら欄ごと隠す
  function renderOptionButtons(fieldset, container, values, selected) {
    if (values.length < 2) {
      fieldset.classList.add("hidden");
      return;
    }
    fieldset.classList.remove("hidden");
    container.innerHTML = "";
    [ALL, ...values].forEach((value) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "count-btn";
      btn.dataset.value = value;
      btn.textContent = value === ALL ? "すべて" : value;
      btn.classList.toggle("is-selected", value === selected);
      container.appendChild(btn);
    });
  }

  function renderFieldOptions() {
    renderOptionButtons(el.fieldField, el.fieldOptions, fieldList(), state.selectedField);
  }

  function renderUnitOptions() {
    renderOptionButtons(el.unitField, el.unitOptions, unitList(), state.selectedUnit);
  }

  function renderCountOptions() {
    el.countOptions.querySelectorAll(".count-btn").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.count === String(state.selectedCount));
    });
  }

  function updateStartHint() {
    const n = poolForCategory().length;
    el.startHint.textContent = `この範囲の問題は全 ${n} 問です。`;
  }

  function renderQuestion() {
    state.answered = false;
    const q = state.sessionQuestions[state.currentIndex];
    const total = state.sessionQuestions.length;
    const current = state.currentIndex + 1;

    el.progressText.textContent = `第 ${current} 問 / ${total} 問`;
    el.scoreText.textContent = `正解 ${state.correctCount}`;
    el.progressFill.style.width = `${((current - 1) / total) * 100}%`;

    el.promptCategory.textContent = [q.field, q.unit].filter(Boolean).join(" › ");
    el.promptDisplay.textContent = q.text;

    el.choiceRow.querySelectorAll(".choice-btn").forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("is-picked", "is-correct", "is-wrong", "is-answer");
    });

    el.feedback.className = "feedback hidden";
    el.feedback.innerHTML = "";
    el.explanation.className = "explanation hidden";
    el.explanation.textContent = "";
    el.nextBtn.classList.add("hidden");
  }

  function handleAnswer(userAnswer, pickedBtn) {
    if (state.answered) return;
    state.answered = true;
    const q = state.sessionQuestions[state.currentIndex];
    const isCorrect = userAnswer === q.answer;

    el.choiceRow.querySelectorAll(".choice-btn").forEach((btn) => {
      btn.disabled = true;
      // まちがえたときは、正しいほうのボタンに「正解」の印を付ける
      if (!isCorrect && btn !== pickedBtn) btn.classList.add("is-answer");
    });
    pickedBtn.classList.add("is-picked", isCorrect ? "is-correct" : "is-wrong");

    if (isCorrect) {
      state.correctCount++;
      el.feedback.className = "feedback is-correct";
      el.feedback.textContent = `正解！`;
    } else {
      el.feedback.className = "feedback is-wrong";
      el.feedback.innerHTML = `✕ 不正解<span class="feedback-sub">正しい答えは「${markOf(q.answer)}」</span>`;
      state.wrongQuestions.push(q);
    }

    if (q.explanation) {
      el.explanation.className = "explanation";
      el.explanation.textContent = q.explanation;
    }

    el.scoreText.textContent = `正解 ${state.correctCount}`;
    el.progressFill.style.width = `${((state.currentIndex + 1) / state.sessionQuestions.length) * 100}%`;

    const isLast = state.currentIndex === state.sessionQuestions.length - 1;
    el.nextBtn.textContent = isLast ? "結果を見る" : "次の問題";
    el.nextBtn.classList.remove("hidden");
  }

  function goToNextQuestion() {
    state.currentIndex++;
    if (state.currentIndex >= state.sessionQuestions.length) {
      showResult();
    } else {
      renderQuestion();
      window.scrollTo(0, 0);
    }
  }

  function showResult() {
    const total = state.sessionQuestions.length;
    const percent = total > 0 ? Math.round((state.correctCount / total) * 100) : 0;
    el.scoreFraction.textContent = `${state.correctCount} / ${total} 正解`;
    el.scoreRate.textContent = `${percent}%`;

    state.lastResultWrong = state.wrongQuestions.slice();
    el.wrongList.innerHTML = "";

    if (state.lastResultWrong.length > 0) {
      el.wrongSection.classList.remove("hidden");
      el.reviewBtn.classList.remove("hidden");
      state.lastResultWrong.forEach((q) => {
        const li = document.createElement("li");
        li.innerHTML = `<div class="w-text"></div><div class="w-ans"></div><div class="w-exp"></div>`;
        li.querySelector(".w-text").textContent = q.text;
        li.querySelector(".w-ans").textContent = `答え：${markOf(q.answer)}`;
        li.querySelector(".w-exp").textContent = q.explanation || "";
        el.wrongList.appendChild(li);
      });
    } else {
      el.wrongSection.classList.add("hidden");
      el.reviewBtn.classList.add("hidden");
    }

    showScreen("result");
  }

  /* ---------- 開始 ---------- */
  function beginSession(questions) {
    state.sessionQuestions = questions;
    state.currentIndex = 0;
    state.correctCount = 0;
    state.wrongQuestions = [];
    if (questions.length === 0) {
      showDataError("出題できる問題がありません。");
      showScreen("start");
      return;
    }
    showScreen("quiz");
    renderQuestion();
  }

  /* ---------- イベント ---------- */
  el.fieldOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    state.selectedField = btn.dataset.value;
    state.selectedUnit = ALL;   // 分野を変えたら単元は「すべて」に戻す
    renderFieldOptions();
    renderUnitOptions();
    updateStartHint();
  });

  el.unitOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    state.selectedUnit = btn.dataset.value;
    renderUnitOptions();
    updateStartHint();
  });

  el.countOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    const raw = btn.dataset.count;
    state.selectedCount = raw === "all" ? "all" : Number(raw);
    renderCountOptions();
  });

  el.startBtn.addEventListener("click", () => beginSession(pickSessionQuestions(state.selectedCount)));

  el.choiceRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".choice-btn");
    if (!btn) return;
    handleAnswer(btn.dataset.answer === "true", btn);
  });

  el.nextBtn.addEventListener("click", goToNextQuestion);
  el.retryBtn.addEventListener("click", () => beginSession(pickSessionQuestions(state.selectedCount)));
  el.reviewBtn.addEventListener("click", () => {
    if (state.lastResultWrong.length === 0) return;
    beginSession(shuffle(state.lastResultWrong));
  });
  el.homeBtn.addEventListener("click", () => showScreen("start"));

  // キーボード操作：O / 1 で○、X / 2 で×、回答後は Enter で次へ
  document.addEventListener("keydown", (e) => {
    if (el.screenQuiz.classList.contains("hidden")) return;
    if (!state.answered) {
      const k = e.key.toLowerCase();
      if (k === "o" || k === "1") el.choiceRow.querySelector(".choice-maru").click();
      else if (k === "x" || k === "2") el.choiceRow.querySelector(".choice-batsu").click();
      return;
    }
    if (e.key === "Enter" && !el.nextBtn.classList.contains("hidden")) {
      e.preventDefault();
      el.nextBtn.click();
    }
  });

  /* ---------- 初期化 ---------- */
  renderCountOptions();
  loadQuestions();
})();
