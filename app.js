/* =========================================================
   社会クイズ（○×・一問一答） - app.js
   ○×の問題は questions.json、一問一答の問題は ichimon.json から読み込みます。

   ○×の1問:
     { "field": "地理", "unit": "2-1 アジア州", "text": "問題文",
       "answer": true,                // ○なら true、×なら false
       "explanation": "解説" }        // 省略可

   一問一答の1問:
     { "field": "地理", "unit": "2-1 アジア州", "text": "問題文",
       "answer": "季節風",            // 正解（画面に表示する形）
       "accept": ["きせつふう", "モンスーン"], // ほかに正解にする書き方（省略可）
       "explanation": "解説" }        // 省略可
   入力と正解は、全角/半角・カタカナ/ひらがな・空白・句読点のちがいを
   そろえてから比べます（理科の rika-ichimon と同じ）。

   URL に ?mode=ichimon を付けると、一問一答を選んだ状態で開きます。
   ========================================================= */
(() => {
  "use strict";

  /* ---------- DOM参照 ---------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    screenStart: $("screen-start"),
    screenQuiz: $("screen-quiz"),
    screenResult: $("screen-result"),

    startEyebrow: $("start-eyebrow"),
    startLead: $("start-lead"),
    dataStatus: $("data-status"),
    modeOptions: $("mode-options"),
    fieldField: $("field-field"),
    fieldOptions: $("field-options"),
    unitField: $("unit-field"),
    unitOptions: $("unit-options"),
    countOptions: $("count-options"),
    startBtn: $("start-btn"),
    startHint: $("start-hint"),
    mistakeBtn: document.getElementById("mistake-btn"),

    progressText: $("progress-text"),
    scoreText: $("score-text"),
    progressFill: $("progress-fill"),

    promptCategory: $("prompt-category"),
    promptDisplay: $("prompt-display"),
    choiceRow: $("choice-row"),
    answerForm: $("answer-form"),
    answerInput: $("answer-input"),
    submitBtn: $("submit-btn"),
    giveupBtn: $("giveup-btn"),
    feedback: $("feedback"),
    correctAnswer: $("correct-answer"),
    overrideBtn: $("override-btn"),
    explanation: $("explanation"),
    nextBtn: $("next-btn"),

    scoreFraction: $("score-fraction"),
    scoreRate: $("score-rate"),
    wrongSection: $("wrong-section"),
    wrongList: $("wrong-list"),
    reviewBtn: $("review-btn"),
    retryBtn: $("retry-btn"),
    homeBtn: $("home-btn"),
  };

  const ALL = "__all__";

  const MODES = {
    marubatsu: {
      file: "questions.json",
      eyebrow: "TRUE OR FALSE",
      lead: "文章を読んで、正しければ「○」、まちがいがあれば「×」を選ぼう。",
      isValid: (q) => typeof q.answer === "boolean",
    },
    ichimon: {
      file: "ichimon.json",
      eyebrow: "QUESTION & ANSWER",
      lead: "問題を読んで、答えを入力しよう。ひらがなで入力しても正解になるよ。",
      isValid: (q) => typeof q.answer === "string" && q.answer.trim() !== "",
    },
  };

  /* ---------- 状態 ---------- */
  const state = {
    mode: "marubatsu",
    data: { marubatsu: null, ichimon: null }, // 読み込んだ問題（形式ごと）
    allQuestions: [],
    selectedField: ALL,
    selectedUnits: [],   // 選んだ単元（空 = すべて）
    selectedCount: 10,
    sessionQuestions: [],
    currentIndex: 0,
    correctCount: 0,
    wrongQuestions: [],   // { q, mine }
    answered: false,
    lastResultWrong: [],
  };

  /* ---------- 一問一答の答えの比べ方 ---------- */
  function normalize(s) {
    return String(s)
      .normalize("NFKC")
      .toLowerCase()
      // カタカナ → ひらがな
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
      // 空白・句読点・かっこ・記号を取りのぞく
      .replace(/[\s、。，．,.・「」『』（）()［］\[\]〔〕"'！？!?]/g, "")
      // 長音や波線のゆれをそろえる
      .replace(/[ｰ－−—―〜~]/g, "ー");
  }

  function isCorrectInput(q, input) {
    const mine = normalize(input);
    if (mine === "") return false;
    const candidates = [q.answer, ...(Array.isArray(q.accept) ? q.accept : [])];
    return candidates.some((c) => normalize(c) === mine);
  }

  /* ---------- まちがえた問題の記録（mistakes.js） ---------- */
  // 形式ごとに別々に記録する。問題は「単元＋問題文」で見分ける
  function memoKey() {
    return "shakai-" + state.mode;
  }
  function idOf(q) {
    return (q.unit || "") + "|" + q.text;
  }

  function answerLabel(q) {
    return typeof q.answer === "boolean" ? (q.answer ? "○" : "×") : q.answer;
  }

  /* ---------- データ読み込み ---------- */
  async function loadMode(mode) {
    if (state.data[mode]) return state.data[mode];
    const res = await fetch(MODES[mode].file, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error(MODES[mode].file + " の形式が不正です");
    const valid = data.filter(
      (q) => q && typeof q.text === "string" && q.text.trim() !== "" && MODES[mode].isValid(q)
    );
    state.data[mode] = { valid, skipped: data.length - valid.length };
    return state.data[mode];
  }

  async function switchMode(mode) {
    state.mode = mode;
    el.startEyebrow.textContent = MODES[mode].eyebrow;
    el.startLead.textContent = MODES[mode].lead;
    el.modeOptions.querySelectorAll(".count-btn").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.mode === mode);
    });
    el.dataStatus.textContent = "";
    el.startBtn.disabled = true;
    el.startHint.textContent = "問題データを読み込み中…";

    try {
      const { valid, skipped } = await loadMode(mode);
      if (state.mode !== mode) return; // 読み込み中に形式が変わった
      // 分野と単元は、同じ名前があれば選んだまま。なければ「すべて」に戻す
      state.allQuestions = valid;
      if (!fieldList().includes(state.selectedField)) state.selectedField = ALL;
      const units = unitList();
      state.selectedUnits = state.selectedUnits.filter((u) => units.includes(u));

      if (valid.length < 1) {
        showDataError("問題データがありません。" + MODES[mode].file + " を確認してください。");
        return;
      }
      if (skipped > 0) {
        el.dataStatus.textContent = `注意: ${MODES[mode].file} 内に読み込めない項目が ${skipped} 件ありました。`;
      }
      renderFieldOptions();
      renderUnitOptions();
      updateStartHint();
      el.startBtn.disabled = false;
    } catch (err) {
      console.error(err);
      showDataError(
        MODES[mode].file + " を読み込めませんでした。ブラウザで直接 index.html を開いている場合、" +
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

  // 複数選択：押すたびに入れたり外したりする
  function toggle(list, value) {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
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
    if (state.selectedUnits.length === 0) return inField;
    return inField.filter((q) => state.selectedUnits.includes(q.unit));
  }

  function pickSessionQuestions(count) {
    // ふつうは選んだ範囲から、「まちがえた問題だけ」のときは記録にある問題だけから出す
    return Mistakes.pick(memoKey(), shuffle(poolForCategory()), count, idOf);
  }

  /* ---------- 画面遷移・レンダリング ---------- */
  function showScreen(name) {
    el.screenStart.classList.toggle("hidden", name !== "start");
    el.screenQuiz.classList.toggle("hidden", name !== "quiz");
    el.screenResult.classList.toggle("hidden", name !== "result");
    window.scrollTo(0, 0);
  }

  // selected は選んでいるものの一覧（空なら「すべて」）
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
      const isSelected = value === ALL ? selected.length === 0 : selected.includes(value);
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-pressed", String(isSelected));
      container.appendChild(btn);
    });
  }

  function renderFieldOptions() {
    renderOptionButtons(el.fieldField, el.fieldOptions, fieldList(), state.selectedField === ALL ? [] : [state.selectedField]);
  }

  function renderUnitOptions() {
    renderOptionButtons(el.unitField, el.unitOptions, unitList(), state.selectedUnits);
  }

  function renderCountOptions() {
    el.countOptions.querySelectorAll(".count-btn").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.count === String(state.selectedCount));
    });
  }

  function updateStartHint() {
    const pool = poolForCategory();
    el.startHint.textContent = `この範囲の問題は全 ${pool.length} 問です。`;
    Mistakes.showButton(memoKey(), pool, idOf);
  }

  function isIchimon(q) {
    return typeof q.answer === "string";
  }

  function renderQuestion() {
    state.answered = false;
    const q = state.sessionQuestions[state.currentIndex];
    const total = state.sessionQuestions.length;
    const current = state.currentIndex + 1;
    const qa = isIchimon(q);

    el.progressText.textContent = `第 ${current} 問 / ${total} 問`;
    el.scoreText.textContent = `正解 ${state.correctCount}`;
    el.progressFill.style.width = `${((current - 1) / total) * 100}%`;

    el.promptCategory.textContent = [q.field, q.unit].filter(Boolean).join(" › ");
    el.promptDisplay.textContent = q.text;
    el.promptDisplay.classList.toggle("qa", qa);

    // ○×はボタン、一問一答は入力欄
    el.choiceRow.classList.toggle("hidden", qa);
    el.answerForm.classList.toggle("hidden", !qa);

    el.choiceRow.querySelectorAll(".choice-btn").forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("is-picked", "is-correct", "is-wrong", "is-answer");
    });

    el.answerInput.value = "";
    el.answerInput.disabled = false;
    el.answerInput.className = "answer-input";
    el.submitBtn.disabled = false;
    el.giveupBtn.disabled = false;

    el.feedback.className = "feedback hidden";
    el.feedback.innerHTML = "";
    el.correctAnswer.className = "correct-answer hidden";
    el.correctAnswer.innerHTML = "";
    el.overrideBtn.classList.add("hidden");
    el.explanation.className = "explanation hidden";
    el.explanation.textContent = "";
    el.nextBtn.classList.add("hidden");

    // パソコンではすぐ入力できるように。スマホでは画面が動かないよう、タップしてから入力。
    if (qa && window.matchMedia("(pointer: fine)").matches) el.answerInput.focus();
  }

  function showCorrectAnswer(q) {
    el.correctAnswer.className = "correct-answer";
    el.correctAnswer.innerHTML = "正しい答え<strong></strong>";
    el.correctAnswer.querySelector("strong").textContent = q.answer;
  }

  function finishAnswer(q) {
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

  // ○×の答え
  function handleMarubatsu(userAnswer, pickedBtn) {
    if (state.answered) return;
    state.answered = true;
    const q = state.sessionQuestions[state.currentIndex];
    const isCorrect = userAnswer === q.answer;
    Mistakes.record(memoKey(), idOf(q), isCorrect);

    el.choiceRow.querySelectorAll(".choice-btn").forEach((btn) => {
      btn.disabled = true;
      // まちがえたときは、正しいほうのボタンに「正解」の印を付ける
      if (!isCorrect && btn !== pickedBtn) btn.classList.add("is-answer");
    });
    pickedBtn.classList.add("is-picked", isCorrect ? "is-correct" : "is-wrong");

    if (isCorrect) {
      state.correctCount++;
      el.feedback.className = "feedback is-correct";
      el.feedback.textContent = "正解！";
    } else {
      el.feedback.className = "feedback is-wrong";
      el.feedback.innerHTML = `✕ 不正解<span class="feedback-sub">正しい答えは「${answerLabel(q)}」</span>`;
      state.wrongQuestions.push({ q, mine: "" });
    }
    finishAnswer(q);
  }

  // 一問一答の答え
  function handleInput(input, gaveUp) {
    if (state.answered) return;
    const q = state.sessionQuestions[state.currentIndex];
    if (!gaveUp && input.trim() === "") {
      el.answerInput.focus();
      return;
    }
    state.answered = true;
    const isCorrect = !gaveUp && isCorrectInput(q, input);
    Mistakes.record(memoKey(), idOf(q), isCorrect);

    el.answerInput.disabled = true;
    el.submitBtn.disabled = true;
    el.giveupBtn.disabled = true;
    el.answerInput.blur();

    if (isCorrect) {
      state.correctCount++;
      el.answerInput.classList.add("is-correct");
      el.feedback.className = "feedback is-correct";
      el.feedback.textContent = "正解！";
      // 別の書き方で正解したときは、教科書の書き方も見せる
      if (normalize(input) !== normalize(q.answer)) showCorrectAnswer(q);
    } else {
      el.answerInput.classList.add("is-wrong");
      el.feedback.className = "feedback is-wrong";
      el.feedback.textContent = gaveUp ? "答えを確認しよう" : "✕ 不正解";
      showCorrectAnswer(q);
      if (!gaveUp) el.overrideBtn.classList.remove("hidden");
      state.wrongQuestions.push({ q, mine: gaveUp ? "" : input.trim() });
    }
    finishAnswer(q);
  }

  // 表記のちがいで不正解になったとき、自分で正解に直す
  function overrideToCorrect() {
    const q = state.sessionQuestions[state.currentIndex];
    const idx = state.wrongQuestions.findIndex((w) => w.q === q);
    if (idx >= 0) state.wrongQuestions.splice(idx, 1);
    Mistakes.undoWrong(memoKey(), idOf(q));
    state.correctCount++;
    el.answerInput.classList.remove("is-wrong");
    el.answerInput.classList.add("is-correct");
    el.feedback.className = "feedback is-correct";
    el.feedback.textContent = "正解にしました";
    el.overrideBtn.classList.add("hidden");
    el.scoreText.textContent = `正解 ${state.correctCount}`;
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

    state.lastResultWrong = state.wrongQuestions.map((w) => w.q);
    el.wrongList.innerHTML = "";

    if (state.wrongQuestions.length > 0) {
      el.wrongSection.classList.remove("hidden");
      el.reviewBtn.classList.remove("hidden");
      state.wrongQuestions.forEach(({ q, mine }) => {
        const li = document.createElement("li");
        li.innerHTML = `<div class="w-text"></div><div class="w-ans"></div><div class="w-mine"></div><div class="w-exp"></div>`;
        li.querySelector(".w-text").textContent = q.text;
        li.querySelector(".w-ans").textContent = `答え：${answerLabel(q)}`;
        li.querySelector(".w-mine").textContent = mine ? `あなたの答え：${mine}` : "";
        li.querySelector(".w-exp").textContent = q.explanation || "";
        el.wrongList.appendChild(li);
      });
    } else {
      el.wrongSection.classList.add("hidden");
      el.reviewBtn.classList.add("hidden");
    }

    Mistakes.showRetry(memoKey(), poolForCategory(), idOf);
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
  el.modeOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn || btn.dataset.mode === state.mode) return;
    switchMode(btn.dataset.mode);
  });

  el.fieldOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    state.selectedField = btn.dataset.value;
    state.selectedUnits = [];   // 分野を変えたら単元は「すべて」に戻す
    renderFieldOptions();
    renderUnitOptions();
    updateStartHint();
  });

  el.unitOptions.addEventListener("click", (e) => {
    const btn = e.target.closest(".count-btn");
    if (!btn) return;
    state.selectedUnits = btn.dataset.value === ALL ? [] : toggle(state.selectedUnits, btn.dataset.value);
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

  el.startBtn.addEventListener("click", () => {
    Mistakes.setOnly(false);
    beginSession(pickSessionQuestions(state.selectedCount));
  });
  el.mistakeBtn.addEventListener("click", () => {
    Mistakes.setOnly(true);
    beginSession(pickSessionQuestions(state.selectedCount));
  });

  el.choiceRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".choice-btn");
    if (!btn) return;
    handleMarubatsu(btn.dataset.answer === "true", btn);
  });

  el.answerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleInput(el.answerInput.value, false);
  });
  // 漢字変換を確定する Enter で送信されないようにする（Safari 対策：keyCode 229）
  el.answerInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) e.preventDefault();
  });
  el.giveupBtn.addEventListener("click", () => handleInput("", true));
  el.overrideBtn.addEventListener("click", overrideToCorrect);

  el.nextBtn.addEventListener("click", goToNextQuestion);
  el.retryBtn.addEventListener("click", () => beginSession(pickSessionQuestions(state.selectedCount)));
  el.reviewBtn.addEventListener("click", () => {
    if (state.lastResultWrong.length === 0) return;
    beginSession(shuffle(state.lastResultWrong));
  });
  el.homeBtn.addEventListener("click", () => {
    updateStartHint(); // まちがえた問題の数を新しくする
    showScreen("start");
  });

  // キーボード操作：○×は O / 1 で○、X / 2 で×。回答後は Enter で次へ（漢字変換中の Enter は無視）
  document.addEventListener("keydown", (e) => {
    if (el.screenQuiz.classList.contains("hidden")) return;
    if (e.isComposing) return;
    const q = state.sessionQuestions[state.currentIndex];
    if (!state.answered) {
      if (!q || isIchimon(q)) return;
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
  const params = new URLSearchParams(location.search);
  switchMode(params.get("mode") === "ichimon" ? "ichimon" : "marubatsu");
})();
