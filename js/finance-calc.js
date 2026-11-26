(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const LOAN_PRESETS = {
    ihtiyac: { kkdf: 15, bsmv: 15 },
    tasit: { kkdf: 15, bsmv: 15 },
    konut: { kkdf: 0, bsmv: 0 }
  };

  const currencyFormatter = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatTL(val) {
    return `${currencyFormatter.format(Number.isFinite(val) ? val : 0)} ₺`;
  }

  /**
   * Compute Turkish loan amortization schedule including KKDF and BSMV on interest.
   */
  function computeLoanSchedule(principal, months, monthlyRatePct, kkdfPct, bsmvPct) {
    const P = Math.max(0, Number(principal) || 0);
    const n = Math.max(1, Math.min(360, Math.round(Number(months) || 1)));
    const r = Math.max(0, Number(monthlyRatePct) || 0) / 100;
    const kRate = Math.max(0, Number(kkdfPct) || 0) / 100;
    const bRate = Math.max(0, Number(bsmvPct) || 0) / 100;
    const rEff = r * (1 + kRate + bRate);

    let monthlyPayment = 0;
    if (P > 0) {
      if (rEff === 0) {
        monthlyPayment = P / n;
      } else {
        const factor = Math.pow(1 + rEff, n);
        monthlyPayment = (P * rEff * factor) / (factor - 1);
      }
    }

    const schedule = [];
    let remaining = P;
    let totalPay = 0;
    let totalInterest = 0;
    let totalKkdf = 0;
    let totalBsmv = 0;

    for (let i = 1; i <= n; i += 1) {
      const interest = remaining * r;
      const kkdf = interest * kRate;
      const bsmv = interest * bRate;
      const isLast = i === n;
      const principalPart = isLast ? remaining : Math.max(0, monthlyPayment - interest - kkdf - bsmv);
      const payment = isLast ? principalPart + interest + kkdf + bsmv : monthlyPayment;
      remaining = isLast ? 0 : Math.max(0, remaining - principalPart);

      totalPay += payment;
      totalInterest += interest;
      totalKkdf += kkdf;
      totalBsmv += bsmv;

      schedule.push({
        month: i,
        payment,
        principal: principalPart,
        interest,
        kkdf,
        bsmv,
        remaining
      });
    }

    const effectiveAnnualPct = (Math.pow(1 + rEff, 12) - 1) * 100;

    return {
      monthlyPayment,
      totalPay,
      totalInterest,
      totalKkdf,
      totalBsmv,
      totalCost: totalInterest + totalKkdf + totalBsmv,
      effectiveAnnualPct,
      schedule
    };
  }

  /**
   * Compute Turkish time-deposit interest with withholding tax (stopaj) & optional compounding.
   */
  function computeDepositResult(principal, annualRatePct, days, stopajPct, compounding, periods) {
    const P = Math.max(0, Number(principal) || 0);
    const rate = Math.max(0, Number(annualRatePct) || 0) / 100;
    const d = Math.max(1, Math.round(Number(days) || 1));
    const taxRate = Math.max(0, Math.min(100, Number(stopajPct) || 0)) / 100;
    const count = compounding ? Math.max(1, Math.min(36, Math.round(Number(periods) || 1))) : 1;

    let current = P;
    let totalGross = 0;
    let totalTax = 0;
    let totalNet = 0;
    const rows = [];

    for (let k = 1; k <= count; k += 1) {
      const gross = current * rate * (d / 365);
      const tax = gross * taxRate;
      const net = gross - tax;
      const endBalance = current + net;

      totalGross += gross;
      totalTax += tax;
      totalNet += net;

      rows.push({
        period: k,
        startBalance: current,
        gross,
        tax,
        net,
        endBalance
      });

      current = endBalance;
    }

    const totalDays = d * count;
    const effectiveNetAnnualPct =
      P > 0 && totalDays > 0 ? (Math.pow(current / P, 365 / totalDays) - 1) * 100 : 0;

    return {
      netInterest: totalNet,
      maturityTotal: current,
      grossInterest: totalGross,
      stopajAmount: totalTax,
      effectiveNetAnnualPct,
      rows
    };
  }

  function getDefaultStopaj(depType, days) {
    if (depType === 'dth') return 25;
    if (days <= 180) return 17.5;
    if (days <= 365) return 15;
    return 10;
  }

  function init() {
    const Utils = OmniTools.Utils;

    const subtabBtns = document.querySelectorAll('.fin-subtab');
    const loanPanel = document.getElementById('fin-panel-loan');
    const depositPanel = document.getElementById('fin-panel-deposit');

    if (!loanPanel || !depositPanel) return;

    // Loan Elements
    const loanTypeBtns = document.querySelectorAll('.loan-type-btn');
    const loanAmountEl = document.getElementById('loan-amount');
    const loanTermEl = document.getElementById('loan-term');
    const loanRateEl = document.getElementById('loan-rate');
    const loanKkdfEl = document.getElementById('loan-kkdf');
    const loanBsmvEl = document.getElementById('loan-bsmv');
    const loanMonthlyEl = document.getElementById('loan-monthly-pay');
    const loanTotalPayEl = document.getElementById('loan-total-pay');
    const loanTotalIntEl = document.getElementById('loan-total-interest');
    const loanTaxBreakEl = document.getElementById('loan-tax-breakdown');
    const loanEffAnnualEl = document.getElementById('loan-effective-annual');
    const loanScheduleBody = document.getElementById('loan-schedule-body');
    const loanExportCsvBtn = document.getElementById('loan-export-csv');
    const loanExportXlsxBtn = document.getElementById('loan-export-xlsx');

    // Deposit Elements
    const depTypeBtns = document.querySelectorAll('.dep-type-btn');
    const depAmountEl = document.getElementById('dep-amount');
    const depRateEl = document.getElementById('dep-rate');
    const depDaysEl = document.getElementById('dep-days');
    const depStopajEl = document.getElementById('dep-stopaj');
    const depDayPresets = document.querySelectorAll('.dep-day-preset');
    const depCompChk = document.getElementById('dep-compounding');
    const depPeriodsWrap = document.getElementById('dep-periods-wrap');
    const depPeriodsEl = document.getElementById('dep-periods');
    const depNetIntEl = document.getElementById('dep-net-interest');
    const depMaturityEl = document.getElementById('dep-maturity-total');
    const depGrossEl = document.getElementById('dep-gross-interest');
    const depStopajAmtEl = document.getElementById('dep-stopaj-amount');
    const depEffNetEl = document.getElementById('dep-effective-net-rate');
    const depScheduleWrap = document.getElementById('dep-schedule-wrap');
    const depScheduleBody = document.getElementById('dep-schedule-body');

    let latestLoanResult = null;
    let depAccountType = 'tl';

    function updateLoanUI() {
      const res = computeLoanSchedule(
        loanAmountEl.value,
        loanTermEl.value,
        loanRateEl.value,
        loanKkdfEl.value,
        loanBsmvEl.value
      );
      latestLoanResult = res;

      loanMonthlyEl.textContent = formatTL(res.monthlyPayment);
      loanTotalPayEl.textContent = formatTL(res.totalPay);
      loanTotalIntEl.textContent = formatTL(res.totalCost);
      loanTaxBreakEl.textContent = `Faiz: ${formatTL(res.totalInterest)} • KKDF: ${formatTL(res.totalKkdf)} • BSMV: ${formatTL(res.totalBsmv)}`;
      loanEffAnnualEl.textContent = `%${res.effectiveAnnualPct.toFixed(2)}`;

      loanScheduleBody.innerHTML = '';
      const frag = document.createDocumentFragment();
      res.schedule.forEach((row) => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-white/[0.03]';
        tr.innerHTML = `
          <td class="px-3 py-2">${row.month}</td>
          <td class="px-3 py-2">${formatTL(row.payment)}</td>
          <td class="px-3 py-2">${formatTL(row.principal)}</td>
          <td class="px-3 py-2">${formatTL(row.interest)}</td>
          <td class="px-3 py-2">${formatTL(row.kkdf)}</td>
          <td class="px-3 py-2">${formatTL(row.bsmv)}</td>
          <td class="px-3 py-2">${formatTL(row.remaining)}</td>
        `;
        frag.appendChild(tr);
      });
      loanScheduleBody.appendChild(frag);
    }

    function updateDepositUI() {
      const compounding = Boolean(depCompChk.checked);
      depPeriodsWrap.classList.toggle('hidden', !compounding);

      const res = computeDepositResult(
        depAmountEl.value,
        depRateEl.value,
        depDaysEl.value,
        depStopajEl.value,
        compounding,
        depPeriodsEl.value
      );

      depNetIntEl.textContent = formatTL(res.netInterest);
      depMaturityEl.textContent = formatTL(res.maturityTotal);
      depGrossEl.textContent = `Brüt: ${formatTL(res.grossInterest)}`;
      depStopajAmtEl.textContent = `Stopaj: -${formatTL(res.stopajAmount)}`;
      depEffNetEl.textContent = `%${res.effectiveNetAnnualPct.toFixed(2)}`;

      if (compounding && res.rows.length > 1) {
        depScheduleWrap.classList.remove('hidden');
        depScheduleBody.innerHTML = '';
        const frag = document.createDocumentFragment();
        res.rows.forEach((row) => {
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td class="px-3 py-2">${row.period}. Dönem</td>
            <td class="px-3 py-2">${formatTL(row.startBalance)}</td>
            <td class="px-3 py-2">${formatTL(row.gross)}</td>
            <td class="px-3 py-2">-${formatTL(row.tax)}</td>
            <td class="px-3 py-2">${formatTL(row.net)}</td>
            <td class="px-3 py-2">${formatTL(row.endBalance)}</td>
          `;
          frag.appendChild(tr);
        });
        depScheduleBody.appendChild(frag);
      } else {
        depScheduleWrap.classList.add('hidden');
      }
    }

    // Sub-tab Switching
    subtabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.finTab;
        subtabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        loanPanel.classList.toggle('hidden', key !== 'loan');
        depositPanel.classList.toggle('hidden', key !== 'deposit');
      });
    });

    // Loan Events
    loanTypeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.loanType;
        loanTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        if (LOAN_PRESETS[type]) {
          loanKkdfEl.value = String(LOAN_PRESETS[type].kkdf);
          loanBsmvEl.value = String(LOAN_PRESETS[type].bsmv);
        }
        updateLoanUI();
      });
    });

    [loanKkdfEl, loanBsmvEl].forEach((input) => {
      input.addEventListener('input', () => {
        loanTypeBtns.forEach((b) => b.classList.toggle('active', b.dataset.loanType === 'ozel'));
        updateLoanUI();
      });
    });

    [loanAmountEl, loanTermEl, loanRateEl].forEach((input) => {
      input.addEventListener('input', updateLoanUI);
    });

    loanExportCsvBtn.addEventListener('click', () => {
      if (!latestLoanResult || latestLoanResult.schedule.length === 0) return;
      const header = ['Taksit', 'Taksit Tutari (TL)', 'Anapara (TL)', 'Faiz (TL)', 'KKDF (TL)', 'BSMV (TL)', 'Kalan Anapara (TL)'];
      const lines = [header.join(',')];
      latestLoanResult.schedule.forEach((r) => {
        lines.push([
          r.month,
          r.payment.toFixed(2),
          r.principal.toFixed(2),
          r.interest.toFixed(2),
          r.kkdf.toFixed(2),
          r.bsmv.toFixed(2),
          r.remaining.toFixed(2)
        ].join(','));
      });
      Utils.saveFileWithPrompt('\uFEFF' + lines.join('\n'), 'kredi-odeme-plani.csv', 'text/csv;charset=utf-8');
    });

    loanExportXlsxBtn.addEventListener('click', () => {
      if (!latestLoanResult || latestLoanResult.schedule.length === 0) return;
      if (!global.XLSX) {
        Utils.showToast('SheetJS (xlsx) kütüphanesi yüklenemedi.', 'error');
        return;
      }
      const rows = latestLoanResult.schedule.map((r) => ({
        'Taksit': r.month,
        'Taksit Tutarı (TL)': Number(r.payment.toFixed(2)),
        'Anapara (TL)': Number(r.principal.toFixed(2)),
        'Faiz (TL)': Number(r.interest.toFixed(2)),
        'KKDF (TL)': Number(r.kkdf.toFixed(2)),
        'BSMV (TL)': Number(r.bsmv.toFixed(2)),
        'Kalan Anapara (TL)': Number(r.remaining.toFixed(2))
      }));
      const ws = global.XLSX.utils.json_to_sheet(rows);
      const wb = global.XLSX.utils.book_new();
      global.XLSX.utils.book_append_sheet(wb, ws, 'Odeme Plani');
      const arr = global.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      Utils.saveFileWithPrompt(
        arr,
        'kredi-odeme-plani.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    });

    // Deposit Events
    depTypeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        depAccountType = btn.dataset.depType === 'dth' ? 'dth' : 'tl';
        depTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        depStopajEl.value = String(getDefaultStopaj(depAccountType, parseInt(depDaysEl.value, 10) || 32));
        updateDepositUI();
      });
    });

    depDayPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = parseInt(btn.dataset.days, 10) || 32;
        depDaysEl.value = String(d);
        depStopajEl.value = String(getDefaultStopaj(depAccountType, d));
        updateDepositUI();
      });
    });

    depDaysEl.addEventListener('input', () => {
      const d = parseInt(depDaysEl.value, 10) || 32;
      depStopajEl.value = String(getDefaultStopaj(depAccountType, d));
      updateDepositUI();
    });

    [depAmountEl, depRateEl, depStopajEl, depPeriodsEl].forEach((input) => {
      input.addEventListener('input', updateDepositUI);
    });
    depCompChk.addEventListener('change', updateDepositUI);

    updateLoanUI();
    updateDepositUI();
  }

  OmniTools.FinanceCalc = {
    init,
    computeLoanSchedule,
    computeDepositResult
  };
})(window);
