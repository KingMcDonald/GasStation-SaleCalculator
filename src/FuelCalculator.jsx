import { useState, useEffect, useCallback } from "react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

const STORAGE_KEY = "fuel-calculator-data";

const TYPES = {
  P: { label: "Premium", color: "#10b981", light: "#ecfdf5", border: "#6ee7b7", dark: "#065f46" },
  U: { label: "Unleaded", color: "#3b82f6", light: "#eff6ff", border: "#93c5fd", dark: "#1e3a8a" },
  D: { label: "Diesel", color: "#f59e0b", light: "#fffbeb", border: "#fcd34d", dark: "#78350f" },
};

const fmt = (n) =>
  isNaN(n) ? "—" : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const uid = () => crypto.randomUUID();

const parseNum = (s) => {
  if (s === "" || s === null || s === undefined) return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
};

function ReadingInput({ label, value, onChange, placeholder = "000000.00" }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: "#64748b", marginBottom: 3, fontWeight: 700, letterSpacing: 0.5 }}>{label}</div>
      <input
        type="number"
        inputMode="decimal"
        step="0.01"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: "100%", padding: "8px 10px", borderRadius: 8,
          border: "1.5px solid #e2e8f0", fontSize: 14, fontFamily: "'Courier New', monospace",
          boxSizing: "border-box", background: "#fff", color: "#1e293b", outline: "none",
          transition: "border-color 0.15s",
        }}
        onFocus={(e) => (e.target.style.borderColor = "#6366f1")}
        onBlur={(e) => (e.target.style.borderColor = "#e2e8f0")}
      />
    </div>
  );
}

function SummaryRow({ label, value, sign = "", color = "#f1f5f9", textColor = "#1e293b", bold = false, large = false }) {
  return (
    <div style={{
      display: "flex", justifyContent: "space-between", alignItems: "center",
      padding: "8px 12px", borderRadius: 8, background: color, marginBottom: 6,
    }}>
      <span style={{ fontSize: large ? 15 : 13, color: textColor, fontWeight: bold ? 700 : 400 }}>{label}</span>
      <span style={{ fontSize: large ? 16 : 14, fontWeight: bold ? 800 : 600, color: textColor, fontFamily: "'Courier New', monospace" }}>
        {sign}₱{fmt(value)}
      </span>
    </div>
  );
}

function SummaryInput({ label, value, onChange, sign = "−" }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4, fontWeight: 600 }}>{sign} {label}</div>
      <input
        type="number"
        inputMode="decimal"
        step="0.01"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: "100%", padding: "9px 12px", borderRadius: 8,
          border: "1.5px solid #334155", background: "#0f172a",
          color: "white", fontSize: 14, fontFamily: "'Courier New', monospace",
          boxSizing: "border-box", outline: "none",
        }}
      />
    </div>
  );
}

export default function FuelCalculator() {
  const [name, setName] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [shiftType, setShiftType] = useState("AM");
  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState({ ws: "", expenses: "", deposit: "", cash: "" });
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [notes, setNotes] = useState("");
  const [readingHistory, setReadingHistory] = useState({});
  const [validationWarnings, setValidationWarnings] = useState([]);
  const [showMenu, setShowMenu] = useState(false);
  const [showReadingsModal, setShowReadingsModal] = useState(false);
  const [readingsDB, setReadingsDB] = useState({});

  // Persist state to localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const data = JSON.parse(saved);
        if (data.name !== undefined) setName(data.name);
        if (data.date !== undefined) setDate(data.date);
        if (data.products?.length) setProducts(data.products);
        if (data.summary) setSummary(data.summary);
        if (data.startTime) setStartTime(data.startTime);
        if (data.endTime) setEndTime(data.endTime);
        if (data.notes) setNotes(data.notes);
      }
    } catch (e) { /* ignore parse errors */ }
  }, []);

  // Load previous readings history
  useEffect(() => {
    try {
      const historyKey = `fuel-history-${date}`;
      const history = localStorage.getItem(historyKey);
      if (history) {
        setReadingHistory(JSON.parse(history));
      }
    } catch (e) { /* ignore */ }
  }, [date]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, date, products, summary, startTime, endTime, notes }));
    } catch (e) { /* ignore storage errors */ }
  }, [name, date, products, summary, startTime, endTime, notes]);

  // Save reading history when products change
  useEffect(() => {
    try {
      const history = {};
      products.forEach((p, pIdx) => {
        p.readings.forEach((r, rIdx) => {
          if (r.latest) {
            const key = `${p.type}-pump-${rIdx}`;
            history[key] = r.latest;
          }
        });
      });
      if (Object.keys(history).length > 0) {
        const historyKey = `fuel-history-${date}`;
        localStorage.setItem(historyKey, JSON.stringify(history));
      }
    } catch (e) { /* ignore */ }
  }, [products, date]);

  // Load and save readings database
  useEffect(() => {
    try {
      const saved = localStorage.getItem("fuel-readings-db");
      if (saved) setReadingsDB(JSON.parse(saved));
    } catch (e) { /* ignore */ }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("fuel-readings-db", JSON.stringify(readingsDB));
    } catch (e) { /* ignore */ }
  }, [readingsDB]);

  // Compute ──────────────────────────────────────────────────────────────
  const computeProd = (p) => {
    const price = parseNum(p.price);
    const wsLiters = parseNum(p.wsLiters);
    const wsPrice = parseNum(p.wsPrice);
    let totalLiters = 0;
    const rows = p.readings.map((r) => {
      const latest = parseNum(r.latest);
      const prev = parseNum(r.previous);
      const diff = latest - prev;
      totalLiters += diff;
      return { ...r, diff, latest, prev };
    });
    const retailLiters = p.useWS ? totalLiters - wsLiters : totalLiters;
    const retailAmount = retailLiters * price;
    const wsAmount = wsLiters * wsPrice;
    return { totalLiters, retailLiters, retailAmount, wsLiters, wsAmount, rows };
  };

  const allResults = products.map((p) => ({ ...p, res: computeProd(p) }));
  const grandRetail = allResults.reduce((s, p) => s + p.res.retailAmount, 0);

  // Save current reading to database when completed
  const saveReadingToDatabase = useCallback(() => {
    if (!name.trim() || products.length === 0) return;

    const [year, month, day] = date.split("-");
    const key = `${year}-${month}-${day}`;

    // Recompute for current state
    const currentResults = products.map((p) => ({ ...p, res: computeProd(p) }));
    const currentGrandRetail = currentResults.reduce((s, p) => s + p.res.retailAmount, 0);

    const reading = {
      operator: name,
      date: date,
      dateFormatted: new Date(date).toLocaleDateString("en-PH"),
      shift: shiftType,
      startTime,
      endTime,
      notes,
      products: currentResults.map(p => ({
        type: p.type,
        price: p.price,
        total: p.res.retailAmount,
        readings: p.readings,
        useWS: p.useWS,
        wsPrice: p.wsPrice,
        wsLiters: p.res.wsLiters,
        wsAmount: p.res.wsAmount,
        totalLiters: p.res.totalLiters,
        retailLiters: p.res.retailLiters,
        retailAmount: p.res.retailAmount,
      })),
      grandTotal: currentGrandRetail,
      ws: summary.ws,
      expenses: summary.expenses,
      deposit: summary.deposit,
      cash: summary.cash,
      overShort: parseNum(summary.cash) - currentGrandRetail,
      timestamp: new Date().toISOString(),
    };

    setReadingsDB(prev => ({
      ...prev,
      [key]: { ...prev[key], [shiftType]: reading }
    }));
  }, [name, date, products, shiftType, startTime, endTime, notes, summary]);

  // Clear all data
  const clearAllData = useCallback(() => {
    if (confirm("Are you sure you want to clear ALL data and readings? This cannot be undone.")) {
      localStorage.clear();
      setProducts([]);
      setSummary({ ws: "", expenses: "", deposit: "", cash: "" });
      setStartTime("");
      setEndTime("");
      setNotes("");
      setReadingsDB({});
      setShowMenu(false);
      alert("All data cleared!");
    }
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "true") {
      localStorage.removeItem(STORAGE_KEY);
      setName("");
      setDate(new Date().toISOString().slice(0, 10));
      setProducts([]);
      setSummary({ ws: "", expenses: "", deposit: "", cash: "" });
    }
  }, []);

  const clearAll = useCallback(() => {
    if (confirm("Clear all data?")) {
      setProducts([]);
      setSummary({ ws: "", expenses: "", deposit: "", cash: "" });
    }
  }, []);


  // ─── Product mutations ────────────────────────────────────────────────────
  const addProduct = (type) => {
    const lastReadingKey = `${type}-pump-0`;
    const previousValue = readingHistory[lastReadingKey] || "";
    setProducts((prev) => [
      ...prev,
      { id: uid(), type, price: "", readings: [{ id: uid(), latest: "", previous: previousValue }], useWS: false, wsLiters: "", wsPrice: "" },
    ]);
  };

  const updProd = (pid, field, val) =>
    setProducts((prev) => prev.map((p) => (p.id === pid ? { ...p, [field]: val } : p)));

  const removeProd = (pid) => setProducts((prev) => prev.filter((p) => p.id !== pid));

  const addReading = (pid) => {
    const product = products.find(p => p.id === pid);
    if (!product) return;
    const pumpIndex = product.readings.length;
    const lastReadingKey = `${product.type}-pump-${pumpIndex}`;
    const previousValue = readingHistory[lastReadingKey] || "";

    setProducts((prev) =>
      prev.map((p) => (p.id === pid ? { ...p, readings: [...p.readings, { id: uid(), latest: "", previous: previousValue }] } : p))
    );
  };

  const updReading = (pid, rid, field, val) => {
    if (field === "latest") {
      const product = products.find((p) => p.id === pid);
      if (product) {
        const reading = product.readings.find((r) => r.id === rid);
        if (reading && reading.previous && parseNum(val) < parseNum(reading.previous)) {
          setValidationWarnings([`⚠️ ${TYPES[product.type].label}: Latest (${val}) < Previous (${reading.previous})`]);
          setTimeout(() => setValidationWarnings([]), 5000);
        } else {
          setValidationWarnings([]);
        }
      }
    }

    setProducts((prev) =>
      prev.map((p) =>
        p.id === pid ? { ...p, readings: p.readings.map((r) => (r.id === rid ? { ...r, [field]: val } : r)) } : p
      )
    );
  };

  const removeReading = (pid, rid) =>
    setProducts((prev) =>
      prev.map((p) => (p.id === pid ? { ...p, readings: p.readings.filter((r) => r.id !== rid) } : p))
    );

  const ws = parseNum(summary.ws);
  const expenses = parseNum(summary.expenses);
  const deposit = parseNum(summary.deposit);
  const cash = parseNum(summary.cash);
  const afterWS = grandRetail + ws;
  const afterExp = afterWS - expenses;
  const afterDep = afterExp - deposit;
  const overShort = afterDep - cash;
  const hasCash = summary.cash !== "";

  // ─── PDF Generation ────────────────────────────────────────────────────
  const savePDF = useCallback(() => {
    if (!name.trim()) {
      alert("Please enter an operator name before saving");
      return;
    }

    if (products.length === 0) {
      alert("No products to save");
      return;
    }

    // Auto-save to reading history
    saveReadingToDatabase();

    try {
      // Helper function to convert hex color to RGB
      const hexToRgb = (hex) => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [0, 0, 0];
      };

      // Format date as MM/DD/YYYY
      const dateObj = new Date(date);
      const month = String(dateObj.getMonth() + 1).padStart(2, "0");
      const day = String(dateObj.getDate()).padStart(2, "0");
      const year = dateObj.getFullYear();
      const formattedDate = `${month}/${day}/${year}`;
      const filename = `Reading (${formattedDate}).pdf`;

      // Create PDF document
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      let yPosition = 15;

      // Helper function for adding text
      const addText = (text, size = 10, bold = false, color = [0, 0, 0]) => {
        pdf.setFontSize(size);
        pdf.setTextColor(...color);
        pdf.setFont(undefined, bold ? "bold" : "normal");
        const lines = pdf.splitTextToSize(text, pageWidth - 20);
        pdf.text(lines, 10, yPosition);
        yPosition += size * 0.5 * lines.length + 2;
      };

      // Header Section
      pdf.setFillColor(30, 41, 59);
      pdf.rect(0, 0, pageWidth, 30, "F");

      pdf.setFontSize(20);
      pdf.setTextColor(255, 255, 255);
      pdf.setFont(undefined, "bold");
      pdf.text("FUEL SALES REPORT", 10, 12);

      pdf.setFontSize(10);
      pdf.text(`Date: ${formattedDate}`, 10, 20);
      pdf.text(`Operator: ${name}`, 10, 25);

      if (startTime && endTime) {
        const duration = Math.round((parseNum(endTime.replace(":", ".")) - parseNum(startTime.replace(":", "."))) * 60) / 60;
        pdf.setFontSize(9);
        pdf.text(`Shift: ${startTime} - ${endTime}`, 10, 30);
      }

      yPosition = 35;

      // Product Sections
      allResults.forEach((p, index) => {
        const t = TYPES[p.type];
        const res = p.res;

        // Check if we need a new page
        if (yPosition > pageHeight - 50) {
          pdf.addPage();
          yPosition = 15;
        }

        // Product header
        pdf.setFillColor(...hexToRgb(t.color));
        pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
        pdf.setFontSize(12);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.text(`${t.label} (${p.type}) - #${index + 1}`, 12, yPosition + 6);
        yPosition += 12;

        // Price
        pdf.setFontSize(10);
        pdf.setTextColor(0, 0, 0);
        pdf.setFont(undefined, "normal");
addText(`Price per Liter: ₱${parseNum(p.price).toFixed(2)}`);

          // Readings details
          addText("Pump Readings:", 10, true);
          res.rows.forEach((r, ri) => {
            const readingText = `  Pump ${ri + 1}: ${fmt(r.latest)} - ${fmt(r.previous)} = ${fmt(r.diff)} L`;
            addText(readingText, 9);
          });

          // Wholesale info if applicable
          if (p.useWS && res.wsLiters > 0) {
            addText("", 8);
            addText("Wholesale Deduction:", 10, true);
            addText(`  WS Liters: ${fmt(res.wsLiters)} L @ ₱${parseNum(p.wsPrice).toFixed(2)}/L`, 9);
            addText(`  WS Amount: ₱${fmt(res.wsAmount)}`, 9, true);
          }

          // Computation section
          addText("", 8);
          addText("Computation:", 10, true);
          addText(`  Total Liters: ${fmt(res.totalLiters)} L`, 9);
          if (res.wsLiters > 0) {
            addText(`  Minus WS Liters: ${fmt(res.wsLiters)} L`, 9);
          }
          addText(`  Retail Liters: ${fmt(res.retailLiters)} L`, 9);
          addText(`  Retail Price: ₱${parseNum(p.price).toFixed(2)}/L`, 9);
          addText(`  -------- Retail Calculation --------`, 9);
          addText(`  Retail Sales: ₱${fmt(res.retailAmount)}`, 10, true, [16, 185, 129]);
          yPosition += 6;
        });

      // Summary Section
      if (yPosition > pageHeight - 80) {
        pdf.addPage();
        yPosition = 15;
      }

      pdf.setFillColor(30, 41, 59);
      pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
      pdf.setFontSize(12);
      pdf.setTextColor(255, 255, 255);
      pdf.setFont(undefined, "bold");
      pdf.text("FINAL SUMMARY", 12, yPosition + 6);
      yPosition += 12;

      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont(undefined, "normal");

      // Per-product type totals
      ["P", "U", "D"].forEach((type) => {
        const grp = allResults.filter((p) => p.type === type);
        if (grp.length) {
          const total = grp.reduce((s, p) => s + p.res.retailAmount, 0);
          const typeLabel = TYPES[type].label;
          pdf.setFont(undefined, "bold");
          addText(`${type} (${typeLabel}): ₱${fmt(total)}`);
          pdf.setFont(undefined, "normal");
        }
      });

      addText("", 8);
      pdf.setFont(undefined, "bold");
      addText(`Products Total: ₱${fmt(grandRetail)}`, 11);
      pdf.setFont(undefined, "normal");
      addText("", 8);

      // Additions and Deductions
      if (summary.ws) {
        addText(`+ Wholesale (WS): ₱${fmt(ws)}`, 10, true);
        addText(`  After WS: ₱${fmt(afterWS)}`, 10, true, [34, 197, 94]);
      }

      addText("", 6);

      if (summary.expenses) {
        addText(`- Expenses: ₱${fmt(expenses)}`, 10, true);
        addText(`  After Expenses: ₱${fmt(afterExp)}`, 10, true);
      }

      addText("", 6);

      if (summary.deposit) {
        addText(`- Deposit: ₱${fmt(deposit)}`, 10, true);
        addText(`  After Deposit: ₱${fmt(afterDep)}`, 10, true);
      }

      addText("", 6);

      if (summary.cash) {
        addText(`- Cash on Hand: ₱${fmt(cash)}`, 10, true);
        addText("", 6);

        // Over/Short calculation
        const statusColor = overShort > 0 ? [220, 38, 38] : overShort < 0 ? [34, 197, 94] : [59, 130, 246];
        const statusText = overShort > 0 ? "SHORT" : overShort < 0 ? "OVER" : "BALANCED";
        pdf.setFillColor(...statusColor);
        pdf.rect(10, yPosition, pageWidth - 20, 12, "F");
        pdf.setFontSize(11);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.text(`${statusText}: ₱${fmt(Math.abs(overShort))}`, 12, yPosition + 7);
        yPosition += 15;
      }

      // Notes Section
      if (notes.trim()) {
        if (yPosition > pageHeight - 50) {
          pdf.addPage();
          yPosition = 15;
        }
        addText("", 8);
        pdf.setFillColor(30, 41, 59);
        pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
        pdf.setFontSize(12);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.text("NOTES & REMARKS", 12, yPosition + 6);
        yPosition += 12;
        pdf.setFontSize(10);
        pdf.setTextColor(0, 0, 0);
        pdf.setFont(undefined, "normal");
        addText(notes);
      }

      // Footer
      pdf.setFontSize(8);
      pdf.setTextColor(150, 150, 150);
      pdf.setFont(undefined, "normal");
      const timestamp = new Date().toLocaleString("en-PH");
      pdf.text(`Generated on ${timestamp}`, 10, pageHeight - 8);

      // Save the PDF
      pdf.save(filename);
      alert(`PDF saved as: ${filename}`);
    } catch (error) {
      console.error("PDF generation error:", error);
      alert("Error generating PDF. Please try again.");
    }
  }, [name, date, products, allResults, summary, grandRetail, afterWS, afterExp, afterDep, overShort, ws, expenses, deposit, cash, hasCash, saveReadingToDatabase]);

  // Export readings history as PDF
  const exportReadingsHistory = useCallback(() => {
    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      let yPosition = 15;

      pdf.setFillColor(30, 41, 59);
      pdf.rect(0, 0, pageWidth, 25, "F");
      pdf.setFontSize(16);
      pdf.setTextColor(255, 255, 255);
      pdf.setFont(undefined, "bold");
      pdf.text("⛽ READINGS HISTORY", 10, 15);

      yPosition = 35;

      // Organize by year and month
      const byYearMonth = {};
      Object.entries(readingsDB).forEach(([dateKey, readings]) => {
        const [year, month, day] = dateKey.split("-");
        const yearMonthKey = `${year}-${month}`;
        if (!byYearMonth[yearMonthKey]) byYearMonth[yearMonthKey] = [];
        byYearMonth[yearMonthKey].push({ dateKey, day, readings });
      });

      const sortedYearMonths = Object.keys(byYearMonth).sort().reverse();

      sortedYearMonths.forEach((yearMonth) => {
        if (yPosition > pageHeight - 40) {
          pdf.addPage();
          yPosition = 15;
        }

        const [year, month] = yearMonth.split("-");
        const monthName = new Date(year, parseInt(month) - 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" });

        pdf.setFontSize(12);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.setFillColor(59, 130, 246);
        pdf.rect(10, yPosition, pageWidth - 20, 7, "F");
        pdf.text(monthName, 12, yPosition + 5);
        yPosition += 10;

        byYearMonth[yearMonth].sort((a, b) => parseInt(b.day) - parseInt(a.day)).forEach((entry) => {
          if (yPosition > pageHeight - 40) {
            pdf.addPage();
            yPosition = 15;
          }

          const { dateKey, day, readings } = entry;
          const dateObj = new Date(dateKey);
          const displayDate = dateObj.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });

          // Date header
          pdf.setFontSize(10);
          pdf.setTextColor(0, 0, 0);
          pdf.setFont(undefined, "bold");
          pdf.text(`📅 ${displayDate}`, 12, yPosition);
          yPosition += 6;

          // AM shift
          if (readings.AM) {
            const am = readings.AM;
            pdf.setFontSize(9);
            pdf.setFont(undefined, "normal");
            pdf.setTextColor(60, 60, 60);
            pdf.text(`🌅 AM (${am.startTime || "—"} to ${am.endTime || "—"}) | ${am.operator}`, 16, yPosition);
            yPosition += 4;
            pdf.setTextColor(100, 100, 100);
            pdf.text(`   Products Total: ₱${fmt(am.grandTotal)}`, 20, yPosition);
            if (am.overShort !== undefined) {
              const status = am.overShort > 0 ? "SHORT" : am.overShort < 0 ? "OVER" : "BALANCED";
              pdf.text(`   ${status}: ₱${fmt(Math.abs(am.overShort))}`, 20, yPosition + 4);
              yPosition += 4;
            }
            yPosition += 6;
          } else {
            pdf.setFontSize(9);
            pdf.setTextColor(220, 38, 38);
            pdf.setFont(undefined, "bold");
            pdf.text(`⚠ AM: MISSING READING`, 16, yPosition);
            yPosition += 6;
          }

          // PM shift
          if (readings.PM) {
            const pm = readings.PM;
            pdf.setFontSize(9);
            pdf.setFont(undefined, "normal");
            pdf.setTextColor(60, 60, 60);
            pdf.text(`🌆 PM (${pm.startTime || "—"} to ${pm.endTime || "—"}) | ${pm.operator}`, 16, yPosition);
            yPosition += 4;
            pdf.setTextColor(100, 100, 100);
            pdf.text(`   Products Total: ₱${fmt(pm.grandTotal)}`, 20, yPosition);
            if (pm.overShort !== undefined) {
              const status = pm.overShort > 0 ? "SHORT" : pm.overShort < 0 ? "OVER" : "BALANCED";
              pdf.text(`   ${status}: ₱${fmt(Math.abs(pm.overShort))}`, 20, yPosition + 4);
              yPosition += 4;
            }
            yPosition += 6;
          } else {
            pdf.setFontSize(9);
            pdf.setTextColor(220, 38, 38);
            pdf.setFont(undefined, "bold");
            pdf.text(`⚠ PM: MISSING READING`, 16, yPosition);
            yPosition += 6;
          }

          yPosition += 2;
        });
      });

      pdf.setFontSize(8);
      pdf.setTextColor(150, 150, 150);
      pdf.setFont(undefined, "normal");
      pdf.text(`Generated on ${new Date().toLocaleString("en-PH")}`, 10, pageHeight - 8);

      pdf.save(`Readings-History-${new Date().toISOString().slice(0, 10)}.pdf`);
      alert("Readings history exported successfully!");
    } catch (error) {
      console.error("Error exporting readings:", error);
      alert("Error exporting readings");
    }
  }, [readingsDB]);

  // Download individual reading as PDF
  const downloadReadingPDF = useCallback((reading) => {
    if (!reading) return;

    try {
      const hexToRgb = (hex) => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [0, 0, 0];
      };

      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      let yPosition = 15;

      const addText = (text, size = 10, bold = false, color = [0, 0, 0]) => {
        pdf.setFontSize(size);
        pdf.setTextColor(...color);
        pdf.setFont(undefined, bold ? "bold" : "normal");
        const lines = pdf.splitTextToSize(text, pageWidth - 20);
        pdf.text(lines, 10, yPosition);
        yPosition += size * 0.5 * lines.length + 2;
      };

      // Header Section
      pdf.setFillColor(30, 41, 59);
      pdf.rect(0, 0, pageWidth, 30, "F");

      pdf.setFontSize(20);
      pdf.setTextColor(255, 255, 255);
      pdf.setFont(undefined, "bold");
      pdf.text("FUEL SALES REPORT", 10, 12);

      pdf.setFontSize(10);
      pdf.setTextColor(255, 255, 255);
      pdf.text(`Date: ${reading.dateFormatted}`, 10, 20);
      pdf.text(`Operator: ${reading.operator}`, 10, 25);

      if (reading.startTime && reading.endTime) {
        pdf.setFontSize(9);
        pdf.text(`Shift: ${reading.startTime} - ${reading.endTime}`, 10, 30);
      }

      yPosition = 35;

      // Product Sections
      if (reading.products && reading.products.length > 0) {
        reading.products.forEach((p, index) => {
          if (yPosition > pageHeight - 50) {
            pdf.addPage();
            yPosition = 15;
          }

          const t = TYPES[p.type];
          pdf.setFillColor(...hexToRgb(t.color));
          pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
          pdf.setFontSize(12);
          pdf.setTextColor(255, 255, 255);
          pdf.setFont(undefined, "bold");
          pdf.text(`${t.label} (${p.type}) - #${index + 1}`, 12, yPosition + 6);
          yPosition += 12;

          pdf.setFontSize(10);
          pdf.setTextColor(0, 0, 0);
          pdf.setFont(undefined, "normal");
          addText(`Price per Liter: ₱${parseNum(p.price).toFixed(2)}`);

          // Pump readings
          addText("Pump Readings:", 10, true);
          if (p.readings) {
            p.readings.forEach((r, ri) => {
              const readingText = `  Pump ${ri + 1}: ${fmt(r.latest)} - ${fmt(r.previous)} = ${fmt(r.latest - r.previous)} L`;
              addText(readingText, 9);
            });
          }

          // Wholesale info if applicable
          if (p.useWS && p.wsLiters > 0) {
            addText("", 8);
            addText("Wholesale Deduction:", 10, true);
            addText(`  WS Liters: ${fmt(p.wsLiters)} L @ ₱${parseNum(p.wsPrice).toFixed(2)}/L`, 9);
            addText(`  WS Amount: ₱${fmt(p.wsAmount)}`, 9, true);
          }

          // Computation section
          addText("", 8);
          addText("Computation:", 10, true);
          addText(`  Total Liters: ${fmt(p.totalLiters || p.total / parseNum(p.price) || 0)} L`, 9);
          if (p.wsLiters > 0) {
            addText(`  Minus WS Liters: ${fmt(p.wsLiters)} L`, 9);
          }
          addText(`  Retail Liters: ${fmt(p.retailLiters || p.totalLiters)} L`, 9);
          addText(`  Retail Price: ₱${parseNum(p.price).toFixed(2)}/L`, 9);
          addText(`  -------- Retail Calculation --------`, 9);
          addText(`  Retail Sales: ₱${fmt(p.retailAmount || p.total)}`, 10, true, [16, 185, 129]);
          yPosition += 6;
        });
      }

      // Summary Section
      if (yPosition > pageHeight - 80) {
        pdf.addPage();
        yPosition = 15;
      }

      pdf.setFillColor(30, 41, 59);
      pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
      pdf.setFontSize(12);
      pdf.setTextColor(255, 255, 255);
      pdf.setFont(undefined, "bold");
      pdf.text("FINAL SUMMARY", 12, yPosition + 6);
      yPosition += 12;

      pdf.setFontSize(10);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont(undefined, "normal");

      // Per-product type totals
      ["P", "U", "D"].forEach((type) => {
        const grp = (reading.products || []).filter((p) => p.type === type);
        if (grp.length) {
          const total = grp.reduce((s, p) => s + (p.retailAmount || p.total), 0);
          const typeLabel = TYPES[type].label;
          pdf.setFont(undefined, "bold");
          addText(`${type} (${typeLabel}): ₱${fmt(total)}`);
          pdf.setFont(undefined, "normal");
        }
      });

      addText("", 8);
      pdf.setFont(undefined, "bold");
      addText(`Products Total: ₱${fmt(reading.grandTotal)}`, 11);
      pdf.setFont(undefined, "normal");
      addText("", 8);

      // Additions and Deductions
      const ws = parseNum(reading.ws || 0);
      const expenses = parseNum(reading.expenses || 0);
      const deposit = parseNum(reading.deposit || 0);
      const cash = parseNum(reading.cash || 0);
      const grandTotal = reading.grandTotal || 0;
      const overShort = (reading.overShort !== undefined) ? reading.overShort : (cash - grandTotal);

      if (ws > 0) {
        addText(`+ Wholesale (WS): ₱${fmt(ws)}`, 10, true);
        addText(`  After WS: ₱${fmt(grandTotal + ws)}`, 10, true, [34, 197, 94]);
      }

      addText("", 6);

      if (expenses > 0) {
        addText(`- Expenses: ₱${fmt(expenses)}`, 10, true);
        addText(`  After Expenses: ₱${fmt(grandTotal + ws - expenses)}`, 10, true);
      }

      addText("", 6);

      if (deposit > 0) {
        addText(`- Deposit: ₱${fmt(deposit)}`, 10, true);
        addText(`  After Deposit: ₱${fmt(grandTotal + ws - expenses - deposit)}`, 10, true);
      }

      addText("", 6);

      if (cash > 0) {
        addText(`- Cash on Hand: ₱${fmt(cash)}`, 10, true);
        addText("", 6);

        // Over/Short calculation
        const statusColor = overShort > 0 ? [220, 38, 38] : overShort < 0 ? [34, 197, 94] : [59, 130, 246];
        const statusText = overShort > 0 ? "SHORT" : overShort < 0 ? "OVER" : "BALANCED";
        pdf.setFillColor(...statusColor);
        pdf.rect(10, yPosition, pageWidth - 20, 12, "F");
        pdf.setFontSize(11);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.text(`${statusText}: ₱${fmt(Math.abs(overShort))}`, 12, yPosition + 7);
        yPosition += 15;
      }

      // Notes Section
      if (reading.notes && reading.notes.trim()) {
        if (yPosition > pageHeight - 50) {
          pdf.addPage();
          yPosition = 15;
        }
        addText("", 8);
        pdf.setFillColor(30, 41, 59);
        pdf.rect(10, yPosition, pageWidth - 20, 8, "F");
        pdf.setFontSize(12);
        pdf.setTextColor(255, 255, 255);
        pdf.setFont(undefined, "bold");
        pdf.text("NOTES & REMARKS", 12, yPosition + 6);
        yPosition += 12;
        pdf.setFontSize(10);
        pdf.setTextColor(0, 0, 0);
        pdf.setFont(undefined, "normal");
        addText(reading.notes);
      }

      // Footer
      pdf.setFontSize(8);
      pdf.setTextColor(150, 150, 150);
      pdf.setFont(undefined, "normal");
      const timestamp = new Date().toLocaleString("en-PH");
      pdf.text(`Generated on ${timestamp}`, 10, pageHeight - 8);

      // Save the PDF with timestamp
      const filename = `${reading.operator}-${reading.dateFormatted.replace(/\//g, "-")}-${reading.shift}.pdf`;
      pdf.save(filename);
    } catch (error) {
      console.error("Error downloading reading:", error);
      alert("Error downloading reading PDF");
    }
  }, []);

  return (
    <div style={{ fontFamily: "'Segoe UI', system-ui, sans-serif", background: "#f0f4f8", minHeight: "100vh", paddingBottom: 40 }}>
      {/* ── Header ── */}
      <div style={{
        background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
        padding: "20px 16px 16px", color: "white",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div style={{
            width: 42, height: 42, borderRadius: 10, background: "linear-gradient(135deg, #22d3ee, #3b82f6)",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20,
          }}>⛽</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: -0.5 }}>Fuel Sales Calculator</div>
            <div style={{ fontSize: 12, color: "#94a3b8" }}>Daily Pump Reading Sheet</div>
          </div>

          {/* Menu Button */}
          <div style={{ position: "relative" }}>
            <button
              onClick={() => setShowMenu(!showMenu)}
              style={{
                background: "rgba(255,255,255,0.1)", border: "none", color: "#94a3b8",
                padding: "8px 10px", borderRadius: 6, cursor: "pointer", fontSize: 20,
              }}
              title="Menu"
            >
              ⋮
            </button>

            {/* Dropdown Menu */}
            {showMenu && (
              <div style={{
                position: "absolute", top: "100%", right: 0, marginTop: 4,
                background: "#1e293b", border: "1px solid #334155", borderRadius: 8,
                minWidth: "200px", boxShadow: "0 4px 12px rgba(0,0,0,0.3)", zIndex: 1000,
              }}>
                <button
                  onClick={() => {
                    setShowReadingsModal(true);
                    setShowMenu(false);
                  }}
                  style={{
                    width: "100%", padding: "10px 14px", border: "none",
                    background: "transparent", color: "#e2e8f0", cursor: "pointer",
                    fontSize: 13, textAlign: "left", borderBottom: "1px solid #334155",
                  }}
                >
                  📂 View Readings
                </button>
                <button
                  onClick={() => {
                    saveReadingToDatabase();
                    setShowMenu(false);
                  }}
                  style={{
                    width: "100%", padding: "10px 14px", border: "none",
                    background: "transparent", color: "#e2e8f0", cursor: "pointer",
                    fontSize: 13, textAlign: "left", borderBottom: "1px solid #334155",
                  }}
                >
                  💾 Save Reading to History
                </button>
                <button
                  onClick={() => {
                    exportReadingsHistory();
                    setShowMenu(false);
                  }}
                  style={{
                    width: "100%", padding: "10px 14px", border: "none",
                    background: "transparent", color: "#e2e8f0", cursor: "pointer",
                    fontSize: 13, textAlign: "left", borderBottom: "1px solid #334155",
                  }}
                >
                  📄 Export History as PDF
                </button>
                <button
                  onClick={() => {
                    clearAllData();
                  }}
                  style={{
                    width: "100%", padding: "10px 14px", border: "none",
                    background: "transparent", color: "#fca5a5", cursor: "pointer",
                    fontSize: 13, textAlign: "left",
                  }}
                >
                  🔄 Reset All Data
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="operator-section" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            aria-label="Operator name"
            placeholder="Operator name (e.g. King/JR)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{
              flex: 1, minWidth: 150, padding: "8px 12px", borderRadius: 8,
              border: "1.5px solid #334155", background: "#0f172a",
              color: "white", fontSize: 13, outline: "none",
            }}
          />

          {/* AM/PM Shift Selector & Date - responsive wrapper */}
          <div className="operator-controls" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 4, background: "#0f172a", padding: 4, borderRadius: 8, border: "1px solid #334155" }}>
              <button
                onClick={() => setShiftType("AM")}
                style={{
                  padding: "8px 14px", minWidth: 44, borderRadius: 6, border: "none",
                  background: shiftType === "AM" ? "#3b82f6" : "transparent",
                  color: shiftType === "AM" ? "white" : "#94a3b8",
                  fontSize: 12, fontWeight: shiftType === "AM" ? 700 : 500,
                  cursor: "pointer", transition: "all 0.2s",
                }}
              >
                AM
              </button>
              <button
                onClick={() => setShiftType("PM")}
                style={{
                  padding: "8px 14px", minWidth: 44, borderRadius: 6, border: "none",
                  background: shiftType === "PM" ? "#3b82f6" : "transparent",
                  color: shiftType === "PM" ? "white" : "#94a3b8",
                  fontSize: 12, fontWeight: shiftType === "PM" ? 700 : 500,
                  cursor: "pointer", transition: "all 0.2s",
                }}
              >
                PM
              </button>
            </div>

            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{
                minWidth: 130, padding: "8px 10px", borderRadius: 8,
                border: "1.5px solid #334155", background: "#0f172a",
                color: "white", fontSize: 13, outline: "none",
              }}
            />
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 520, margin: "0 auto", padding: "16px 12px" }}>
        {/* Time Tracking & Notes */}
        <div style={{ background: "rgba(255,255,255,0.05)", borderRadius: 10, padding: 12, marginBottom: 16, border: "1px solid #334155" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, letterSpacing: 1, marginBottom: 10 }}>
            ⏱️ SHIFT TRACKING & NOTES
          </div>

          {/* Time Fields */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
            <div>
              <label style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, display: "block", marginBottom: 4 }}>Shift Start</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                style={{
                  width: "100%", padding: "8px 10px", borderRadius: 8,
                  border: "1.5px solid #334155", background: "#0f172a",
                  color: "white", fontSize: 12, outline: "none",
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, display: "block", marginBottom: 4 }}>Shift End</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                style={{
                  width: "100%", padding: "8px 10px", borderRadius: 8,
                  border: "1.5px solid #334155", background: "#0f172a",
                  color: "white", fontSize: 12, outline: "none",
                }}
              />
            </div>
          </div>

          {/* Notes Field */}
          <div>
            <label style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, display: "block", marginBottom: 4 }}>📝 Notes (Expenses, Issues, etc.)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Tank maintenance - ₱500, Pump repair - ₱1200, Low sales due to holiday..."
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: "1.5px solid #334155", background: "#0f172a",
                color: "white", fontSize: 12, outline: "none", fontFamily: "inherit",
                minHeight: "70px", resize: "vertical", boxSizing: "border-box",
              }}
            />
          </div>
        </div>

        {/* Validation Warnings */}
        {validationWarnings.length > 0 && (
          <div style={{
            background: "#7f1d1d", border: "1.5px solid #fca5a5", borderRadius: 10,
            padding: 12, marginBottom: 16, color: "#fca5a5", fontSize: 13, fontWeight: 600,
          }}>
            {validationWarnings.map((w, i) => <div key={i} style={{ marginBottom: i < validationWarnings.length - 1 ? 6 : 0 }}>{w}</div>)}
          </div>
        )}

        {/* ── Add Buttons ── */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, letterSpacing: 1, marginBottom: 8 }}>
            ADD PRODUCT TYPE
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            {Object.entries(TYPES).map(([type, t]) => (
              <button
                key={type}
                onClick={() => addProduct(type)}
                style={{
                  padding: "12px 6px", borderRadius: 10, border: `2px solid ${t.border}`,
                  background: t.light, cursor: "pointer", transition: "all 0.15s",
                  display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = t.color; e.currentTarget.style.color = "white"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = t.light; e.currentTarget.style.color = "#1e293b"; }}
              >
                <span style={{ fontSize: 22, fontWeight: 900, color: t.color }}>+{type}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Product Cards ── */}
        {allResults.map((p, pi) => {
          const t = TYPES[p.type];
          const res = p.res;
          const hasData = p.price && res.totalLiters > 0;

          return (
            <div key={p.id} style={{
              background: "white", borderRadius: 14, marginBottom: 14,
              border: `2px solid ${t.border}`, overflow: "hidden",
              boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
            }}>
              {/* Card header */}
              <div style={{ background: t.color, padding: "10px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{
                  width: 30, height: 30, borderRadius: 6, background: "rgba(255,255,255,0.25)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontWeight: 900, fontSize: 16, color: "white",
                }}>{p.type}</div>
                <div style={{ color: "white", fontWeight: 700, flex: 1 }}>
                  {t.label} <span style={{ opacity: 0.7, fontSize: 13 }}>#{pi + 1}</span>
                </div>
                <button
                  onClick={() => removeProd(p.id)}
                  style={{
                    background: "rgba(255,255,255,0.2)", border: "none", color: "white",
                    borderRadius: 6, padding: "4px 8px", cursor: "pointer", fontSize: 12, fontWeight: 600,
                  }}
                >✕</button>
              </div>

              <div style={{ padding: 14 }}>
                {/* Price */}
                <div style={{ marginBottom: 12 }}>
                  <ReadingInput
                    label="RETAIL PRICE PER LITER (₱)"
                    value={p.price}
                    onChange={(v) => updProd(p.id, "price", v)}
                    placeholder="e.g. 79.40"
                  />
                </div>

                {/* Readings */}
                <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, letterSpacing: 0.5, marginBottom: 8 }}>
                  PUMP READINGS
                </div>
                {res.rows.map((r, ri) => (
                  <div key={r.id} style={{
                    background: t.light, borderRadius: 10, padding: 10, marginBottom: 8,
                    border: `1px solid ${t.border}`,
                  }}>
                    <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
                      <div style={{
                        fontSize: 11, fontWeight: 700, color: t.dark,
                        background: t.border, borderRadius: 4, padding: "2px 7px",
                      }}>PUMP {ri + 1}</div>
                      {p.readings.length > 1 && (
                        <button
                          onClick={() => removeReading(p.id, r.id)}
                          style={{ marginLeft: "auto", background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 13 }}
                        >✕</button>
                      )}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 6 }}>
                      <ReadingInput
                        label="LATEST READING"
                        value={p.readings[ri].latest}
                        onChange={(v) => updReading(p.id, r.id, "latest", v)}
                      />
                      <ReadingInput
                        label="PREVIOUS READING"
                        value={p.readings[ri].previous}
                        onChange={(v) => updReading(p.id, r.id, "previous", v)}
                      />
                    </div>
                    {p.readings[ri].latest && p.readings[ri].previous && (
                      <div style={{
                        display: "flex", justifyContent: "space-between",
                        background: "white", borderRadius: 6, padding: "6px 10px",
                        border: `1px solid ${t.border}`,
                      }}>
                        <span style={{ fontSize: 12, color: "#64748b" }}>
                          {parseNum(p.readings[ri].latest).toFixed(2)} − {parseNum(p.readings[ri].previous).toFixed(2)}
                        </span>
                        <span style={{ fontWeight: 800, color: t.color, fontSize: 13, fontFamily: "'Courier New', monospace" }}>
                          {fmt(r.diff)} L
                        </span>
                      </div>
                    )}
                  </div>
                ))}

                <button
                  onClick={() => addReading(p.id)}
                  style={{
                    width: "100%", padding: "8px", borderRadius: 8,
                    border: `2px dashed ${t.border}`, background: "transparent",
                    color: t.color, cursor: "pointer", fontSize: 13, fontWeight: 700, marginBottom: 12,
                  }}
                >+ Add Pump / Nozzle</button>

                {/* Wholesale toggle */}
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", marginBottom: p.useWS ? 10 : 0 }}>
                  <div
                    onClick={() => updProd(p.id, "useWS", !p.useWS)}
                    style={{
                      width: 36, height: 20, borderRadius: 10,
                      background: p.useWS ? t.color : "#cbd5e1", cursor: "pointer",
                      position: "relative", transition: "background 0.2s",
                    }}
                  >
                    <div style={{
                      position: "absolute", top: 2, left: p.useWS ? 18 : 2,
                      width: 16, height: 16, borderRadius: "50%", background: "white",
                      transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                    }} />
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#475569" }}>
                    Wholesale at different price
                  </span>
                </label>

                {p.useWS && (
                  <div style={{
                    background: "#fff7ed", border: "1.5px solid #fed7aa", borderRadius: 10,
                    padding: 12, marginBottom: 8,
                  }}>
                    <div style={{ fontSize: 11, color: "#92400e", fontWeight: 700, letterSpacing: 0.5, marginBottom: 8 }}>
                      WHOLESALE DEDUCTION
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <ReadingInput
                        label="WS LITERS"
                        value={p.wsLiters}
                        onChange={(v) => updProd(p.id, "wsLiters", v)}
                        placeholder="e.g. 438.70"
                      />
                      <ReadingInput
                        label="WS PRICE/LITER"
                        value={p.wsPrice}
                        onChange={(v) => updProd(p.id, "wsPrice", v)}
                        placeholder="wholesale ₱"
                      />
                    </div>
                    {p.wsLiters && p.wsPrice && (
                      <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 12, color: "#92400e" }}>WS Amount:</span>
                        <span style={{ fontWeight: 800, color: "#d97706", fontFamily: "'Courier New', monospace" }}>
                          ₱{fmt(res.wsAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Product result */}
                {hasData && (
                  <div style={{
                    background: t.light, border: `1.5px solid ${t.border}`,
                    borderRadius: 10, padding: 12, marginTop: 8,
                  }}>
                    <div style={{ fontSize: 11, color: t.dark, fontWeight: 700, letterSpacing: 0.5, marginBottom: 8 }}>
                      COMPUTATION
                    </div>
                    <div style={{ fontFamily: "'Courier New', monospace", fontSize: 13, lineHeight: 2 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", color: "#475569" }}>
                        <span>Total Liters</span>
                        <span>{fmt(res.totalLiters)} L</span>
                      </div>
                      {p.useWS && res.wsLiters > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", color: "#d97706" }}>
                          <span>− WS Liters</span>
                          <span>{fmt(res.wsLiters)} L</span>
                        </div>
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", color: "#475569" }}>
                        <span>Retail Liters</span>
                        <span>{fmt(res.retailLiters)} L</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", color: "#475569" }}>
                        <span>× ₱{parseNum(p.price).toFixed(2)}/L</span>
                        <span></span>
                      </div>
                      <div style={{
                        display: "flex", justifyContent: "space-between",
                        borderTop: `2px solid ${t.border}`, paddingTop: 6, marginTop: 4,
                        color: t.color, fontWeight: 900, fontSize: 16,
                      }}>
                        <span>= Retail Sales</span>
                        <span>₱{fmt(res.retailAmount)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {products.length === 0 && (
          <div style={{
            textAlign: "center", padding: "50px 20px", color: "#94a3b8",
            background: "white", borderRadius: 14, border: "2px dashed #e2e8f0",
          }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>⛽</div>
            <div style={{ fontWeight: 700, color: "#64748b", marginBottom: 4 }}>No products yet</div>
            <div style={{ fontSize: 13 }}>Tap + P, + U, or + D above to add a fuel product</div>
          </div>
        )}

        {/* ── Final Summary ── */}
        {products.length > 0 && (
          <div style={{
            background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
            borderRadius: 16, padding: 18, color: "white",
            boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
          }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
              <span>📊</span> Final Summary
              {name && <span style={{ fontSize: 12, color: "#64748b", fontWeight: 400 }}>— {name}</span>}
              <button onClick={clearAll} style={{ marginLeft: "auto", background: "rgba(255,255,255,0.1)", border: "none", color: "#94a3b8", padding: "4px 8px", borderRadius: 4, fontSize: 11, cursor: "pointer" }}>Reset</button>
            </div>

            {/* Per-type retail totals */}
            {["P", "U", "D"].map((type) => {
              const grp = allResults.filter((p) => p.type === type);
              if (!grp.length) return null;
              const total = grp.reduce((s, p) => s + p.res.retailAmount, 0);
              const t = TYPES[type];
              return (
                <div key={type} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "7px 12px", borderRadius: 8, marginBottom: 6,
                  background: "rgba(255,255,255,0.05)", borderLeft: `4px solid ${t.color}`,
                }}>
                  <span style={{ color: t.color, fontWeight: 700, fontSize: 13 }}>
                    {type} — {t.label}
                  </span>
                  <span style={{ fontFamily: "'Courier New', monospace", fontWeight: 700 }}>₱{fmt(total)}</span>
                </div>
              );
            })}

            <SummaryRow label="Products Total" value={grandRetail} color="rgba(255,255,255,0.08)" textColor="#f1f5f9" bold />

            <div style={{ borderTop: "1px solid #334155", margin: "12px 0" }} />

            {/* WS */}
            <SummaryInput label="Wholesale (WS) Cash" value={summary.ws} sign="+" onChange={(v) => setSummary((s) => ({ ...s, ws: v }))} />
            <SummaryRow label="After WS" value={afterWS} color="rgba(34,197,94,0.12)" textColor="#86efac" bold />

            <div style={{ borderTop: "1px solid #334155", margin: "12px 0" }} />

            {/* Expenses */}
            <SummaryInput label="Expenses (Exp.)" value={summary.expenses} sign="−" onChange={(v) => setSummary((s) => ({ ...s, expenses: v }))} />
            <SummaryRow label="After Expenses" value={afterExp} color="rgba(255,255,255,0.05)" textColor="#cbd5e1" />

            {/* Deposit */}
            <SummaryInput label="Deposit" value={summary.deposit} sign="−" onChange={(v) => setSummary((s) => ({ ...s, deposit: v }))} />
            <SummaryRow label="After Deposit" value={afterDep} color="rgba(255,255,255,0.05)" textColor="#cbd5e1" />

            {/* Cash */}
            <SummaryInput label="Cash on Hand" value={summary.cash} sign="−" onChange={(v) => setSummary((s) => ({ ...s, cash: v }))} />

            {/* Over / Short */}
            {hasCash && (
              <div style={{
                marginTop: 12, borderRadius: 12, padding: 16, textAlign: "center",
                background: overShort > 0 ? "linear-gradient(135deg,#7f1d1d,#991b1b)"
                  : overShort < 0 ? "linear-gradient(135deg,#14532d,#166534)"
                    : "linear-gradient(135deg,#1e3a5f,#1d4ed8)",
              }}>
                <div style={{
                  fontSize: 11, fontWeight: 800, letterSpacing: 2, marginBottom: 4,
                  color: overShort > 0 ? "#fca5a5" : overShort < 0 ? "#86efac" : "#93c5fd",
                }}>
                  {overShort > 0 ? "SHORT" : overShort < 0 ? "OVER" : "BALANCED"}
                </div>
                <div style={{ fontSize: 32, fontWeight: 900, fontFamily: "'Courier New', monospace" }}>
                  {overShort > 0 ? "−" : overShort < 0 ? "+" : ""}₱{fmt(Math.abs(overShort))}
                </div>
                <div style={{ fontSize: 12, marginTop: 4, opacity: 0.7 }}>
                  {overShort > 0
                    ? "Cash collected is less than expected"
                    : overShort < 0
                      ? "Cash collected is more than expected"
                      : "Cash matches exactly"}
                </div>
              </div>
            )}

            {/* Save PDF Button */}
            <button
              onClick={savePDF}
              style={{
                width: "100%", marginTop: 16, padding: "14px 16px",
                borderRadius: 10, border: "none",
                background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                color: "white", fontSize: 14, fontWeight: 700,
                cursor: "pointer", transition: "all 0.2s",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "scale(1.02)";
                e.currentTarget.style.boxShadow = "0 8px 20px rgba(59,130,246,0.4)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "scale(1)";
                e.currentTarget.style.boxShadow = "none";
              }}
            >
              <span style={{ fontSize: 16 }}>📄</span>
              Save as PDF
            </button>
          </div>
        )}

        {/* Readings History Modal */}
        {showReadingsModal && (
          <div style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center",
            zIndex: 2000, padding: 16,
          }}>
            <div style={{
              background: "#0f172a", borderRadius: 14, width: "100%", maxWidth: "600px",
              maxHeight: "80vh", overflow: "auto", border: "2px solid #334155",
              boxShadow: "0 10px 40px rgba(0,0,0,0.5)",
            }}>
              {/* Modal Header */}
              <div style={{
                background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
                padding: "16px 20px", borderBottom: "1px solid #334155",
                display: "flex", justifyContent: "space-between", alignItems: "center",
              }}>
                <h2 style={{ color: "white", margin: 0, fontSize: 16, fontWeight: 700 }}>📂 Readings History</h2>
                <button
                  onClick={() => setShowReadingsModal(false)}
                  style={{
                    background: "transparent", border: "none", color: "#94a3b8",
                    cursor: "pointer", fontSize: 24,
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ padding: 20 }}>
                {Object.keys(readingsDB).length === 0 ? (
                  <div style={{ textAlign: "center", color: "#94a3b8", padding: "40px 20px" }}>
                    <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
                    <div style={{ fontSize: 14 }}>No readings recorded yet</div>
                  </div>
                ) : (
                  (() => {
                    const byYearMonth = {};
                    Object.entries(readingsDB).forEach(([dateKey, readings]) => {
                      const [year, month] = dateKey.split("-");
                      const yearMonthKey = `${year}-${month}`;
                      if (!byYearMonth[yearMonthKey]) byYearMonth[yearMonthKey] = [];
                      byYearMonth[yearMonthKey].push({ dateKey, readings });
                    });

                    return Object.keys(byYearMonth)
                      .sort()
                      .reverse()
                      .map((yearMonth) => {
                        const [year, month] = yearMonth.split("-");
                        const monthName = new Date(year, parseInt(month) - 1).toLocaleDateString("en-PH", {
                          month: "long",
                          year: "numeric",
                        });

                        return (
                          <div key={yearMonth} style={{ marginBottom: 20 }}>
                            <div style={{
                              background: "#1e293b", color: "#3b82f6", padding: "8px 12px",
                              borderRadius: 6, fontWeight: 700, fontSize: 13, marginBottom: 12,
                            }}>
                              📅 {monthName}
                            </div>

                            {byYearMonth[yearMonth]
                              .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                              .map(({ dateKey, readings }) => {
                                const dateObj = new Date(dateKey);
                                const displayDate = dateObj.toLocaleDateString("en-PH", {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                });

                                return (
                                  <div
                                    key={dateKey}
                                    style={{
                                      background: "#0f172a", border: "1px solid #334155",
                                      borderRadius: 8, padding: 12, marginBottom: 8,
                                    }}
                                  >
                                    <div style={{ color: "#e2e8f0", fontWeight: 600, marginBottom: 8 }}>
                                      {displayDate}
                                    </div>

                                    {/* AM Shift */}
                                    <div
                                      onClick={() => readings.AM && downloadReadingPDF(readings.AM)}
                                      style={{
                                        background: readings.AM ? "#1e293b" : "#7f1d1d",
                                        border: readings.AM ? "1px solid #334155" : "1px solid #fca5a5",
                                        borderRadius: 6,
                                        padding: 8,
                                        marginBottom: 8,
                                        fontSize: 12,
                                        color: readings.AM ? "#e2e8f0" : "#fca5a5",
                                        cursor: readings.AM ? "pointer" : "default",
                                        transition: "all 0.2s",
                                      }}
                                      onMouseEnter={(e) => {
                                        if (readings.AM) {
                                          e.target.style.background = "#334155";
                                          e.target.style.borderColor = "#64748b";
                                        }
                                      }}
                                      onMouseLeave={(e) => {
                                        if (readings.AM) {
                                          e.target.style.background = "#1e293b";
                                          e.target.style.borderColor = "#334155";
                                        }
                                      }}
                                    >
                                      <div style={{ fontWeight: 600 }}>
                                        {readings.AM ? "🌅 AM" : "⚠️ AM"} {readings.AM ? `(${readings.AM.startTime || "—"})` : ": Missing"}
                                      </div>
                                      {readings.AM && (
                                        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
                                          {readings.AM.operator} • ₱{fmt(readings.AM.grandTotal)}
                                        </div>
                                      )}
                                    </div>

                                    {/* PM Shift */}
                                    <div
                                      onClick={() => readings.PM && downloadReadingPDF(readings.PM)}
                                      style={{
                                        background: readings.PM ? "#1e293b" : "#7f1d1d",
                                        border: readings.PM ? "1px solid #334155" : "1px solid #fca5a5",
                                        borderRadius: 6,
                                        padding: 8,
                                        fontSize: 12,
                                        color: readings.PM ? "#e2e8f0" : "#fca5a5",
                                        cursor: readings.PM ? "pointer" : "default",
                                        transition: "all 0.2s",
                                      }}
                                      onMouseEnter={(e) => {
                                        if (readings.PM) {
                                          e.target.style.background = "#334155";
                                          e.target.style.borderColor = "#64748b";
                                        }
                                      }}
                                      onMouseLeave={(e) => {
                                        if (readings.PM) {
                                          e.target.style.background = "#1e293b";
                                          e.target.style.borderColor = "#334155";
                                        }
                                      }}
                                    >
                                      <div style={{ fontWeight: 600 }}>
                                        {readings.PM ? "🌆 PM" : "⚠️ PM"} {readings.PM ? `(${readings.PM.startTime || "—"})` : ": Missing"}
                                      </div>
                                      {readings.PM && (
                                        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
                                          {readings.PM.operator} • ₱{fmt(readings.PM.grandTotal)}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        );
                      });
                  })()
                )}
              </div>

              {/* Modal Footer */}
              <div style={{
                borderTop: "1px solid #334155", padding: "12px 20px",
                display: "flex", gap: 8, justifyContent: "flex-end",
              }}>
                <button
                  onClick={() => setShowReadingsModal(false)}
                  style={{
                    padding: "8px 16px", borderRadius: 6, border: "none",
                    background: "#334155", color: "#e2e8f0", cursor: "pointer",
                    fontSize: 12, fontWeight: 600,
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
