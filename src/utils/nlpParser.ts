import { Category } from '../types';

export interface ParsedTransaction {
  amount: number | null;
  type: 'income' | 'expense' | null;
  typeUnclear: boolean;
  category: Category;
  date: string; // YYYY-MM-DD
  paymentMethod?: 'UPI' | 'Cash' | 'Credit Card' | 'Debit Card' | 'Net Banking';
  title: string;
  notes?: string;
  confidence: number;
}

export interface ParsedReminder {
  title: string;
  amount: number | null;
  category: string;
  dueDate: string; // YYYY-MM-DD
  time?: string; // HH:mm
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  isAmbiguous: boolean;
  ambiguityReason?: string;
  confidence: number;
}

export interface ParsedGoal {
  title: string;
  target: number | null;
  current: number;
  deadline?: string;
  isAmbiguous: boolean;
  ambiguityReason?: string;
  confidence: number;
}

export interface ParsedBudget {
  category: Category;
  limit: number | null;
  period: string;
  action: 'create' | 'update' | 'set';
  isTotalBudget: boolean;
  isAmbiguous: boolean;
  ambiguityReason?: string;
  confidence: number;
}

// ── Helper: Format Date to YYYY-MM-DD in Local Timezone ────────────────────────
export function toLocalISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ── Transaction NLP Parser ───────────────────────────────────────────────────
export function parseTransactionNLP(input: string): ParsedTransaction {
  const text = input.trim();
  const lower = text.toLowerCase();

  // 1. Amount Extraction
  let amount: number | null = null;
  const kMatch = lower.match(/(?:(?:rs\.?|inr|₹)\s*)?(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    amount = parseFloat(kMatch[1]) * 1000;
  } else {
    // 1st: Check with currency words/symbols or 'income/expense of <number>'
    const currencyWordMatch = lower.match(/(?:(?:rs\.?|inr|₹|amount\s+of|income\s+of|expense\s+of|of)\s*)(\d[\d,]*(?:\.\d+)?)/i)
      || lower.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|bucks)\b/i);

    if (currencyWordMatch) {
      const parsed = parseFloat(currencyWordMatch[1].replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0) {
        amount = parsed;
      }
    } else {
      // 2nd: Standalone numeric digits (not followed by am/pm, date suffixes)
      const digitsMatch = lower.match(/\b(\d[\d,]*(?:\.\d+)?)\b(?!\s*(?:am|pm|st|nd|rd|th|hours?|mins?|days?|months?|years?))/i);
      if (digitsMatch) {
        const parsed = parseFloat(digitsMatch[1].replace(/,/g, ''));
        if (!isNaN(parsed) && parsed > 0) {
          amount = parsed;
        }
      }
    }
  }

  // 2. Type Detection (Income vs Expense)
  const incomeKeywords = [
    'received', 'salary', 'credit', 'credited', 'freelancing', 'freelance', 
    'earned', 'income', 'stipend', 'dividend', 'refund', 'cashback', 'bonus', 'deposit'
  ];
  const expenseKeywords = [
    'spent', 'spend', 'paid', 'pay', 'bought', 'buy', 'petrol', 'diesel', 
    'groceries', 'grocery', 'bill', 'recharge', 'food', 'dinner', 'lunch', 
    'uber', 'ola', 'shopping', 'swiggy', 'zomato', 'expense', 'rent'
  ];

  let hasIncomeClue = incomeKeywords.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
  let hasExpenseClue = expenseKeywords.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));

  if (/\b(income|add income|received|salary|credited)\b/i.test(lower)) {
    hasIncomeClue = true;
  }
  if (/\b(expense|spent|paid for|bought)\b/i.test(lower)) {
    hasExpenseClue = true;
  }

  let type: 'income' | 'expense' | null = null;
  let typeUnclear = false;

  if (hasIncomeClue && !hasExpenseClue) {
    type = 'income';
  } else if (hasExpenseClue && !hasIncomeClue) {
    type = 'expense';
  } else if (hasIncomeClue && hasExpenseClue) {
    if (/salary|freelancing|received income/i.test(lower)) {
      type = 'income';
    } else {
      type = 'expense';
    }
  } else {
    // Unclear intent - prompt user to choose
    type = null;
    typeUnclear = true;
  }

  // 3. Category Mapping
  let category: Category = 'Others';
  if (/petrol|diesel|fuel|uber|ola|taxi|cab|flight|train|bus|metro|travel|auto|toll|commute/i.test(lower)) {
    category = 'Travel';
  } else if (/groceries|grocery|lunch|dinner|breakfast|food|swiggy|zomato|restaurant|snacks|coffee|tea|vegetables|fruits|milk|cafe/i.test(lower)) {
    category = 'Food';
  } else if (/electricity|water|gas|wifi|internet|telecom|broadband|recharge|cylinder|bill|utility/i.test(lower)) {
    category = 'Utilities';
  } else if (/movie|cinema|netflix|prime|hotstar|spotify|game|gaming|party|concert|club/i.test(lower)) {
    category = 'Entertainment';
  } else if (/clothes|dress|shopping|amazon|flipkart|myntra|shoes|watch|electronics|gadget|mall/i.test(lower)) {
    category = 'Shopping';
  } else if (/salary|paycheck|stipend|wages/i.test(lower)) {
    category = 'Salary';
  } else if (/mutual fund|sip|stocks|crypto|bitcoin|shares|gold|fd|investment|bonds/i.test(lower)) {
    category = 'Investment';
  } else if (/freelancing|freelance|consulting|side gig/i.test(lower)) {
    category = 'Others';
  }

  // 4. Payment Method Detection
  let paymentMethod: ParsedTransaction['paymentMethod'] | undefined;
  if (/\b(upi|gpay|google pay|phonepe|paytm|bhim)\b/i.test(lower)) {
    paymentMethod = 'UPI';
  } else if (/\bcash\b/i.test(lower)) {
    paymentMethod = 'Cash';
  } else if (/\bcredit card|cc\b/i.test(lower)) {
    paymentMethod = 'Credit Card';
  } else if (/\bdebit card|dc\b/i.test(lower)) {
    paymentMethod = 'Debit Card';
  } else if (/\bnet banking|netbanking|bank transfer|neft|imps|rtgs\b/i.test(lower)) {
    paymentMethod = 'Net Banking';
  }

  // 5. Date Extraction (local timezone)
  const now = new Date();
  let dateStr = toLocalISODate(now);

  if (/\byesterday\b/i.test(lower)) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    dateStr = toLocalISODate(yesterday);
  } else if (/\btomorrow\b/i.test(lower)) {
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    dateStr = toLocalISODate(tomorrow);
  } else {
    const daysAgoMatch = lower.match(/(\d+)\s*days?\s*ago/i);
    if (daysAgoMatch) {
      const days = parseInt(daysAgoMatch[1], 10);
      const past = new Date(now);
      past.setDate(now.getDate() - days);
      dateStr = toLocalISODate(past);
    } else {
      const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      const monthRegex = /(?:on\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s*(\d{4}))?/i;
      const mMatch = lower.match(monthRegex);
      if (mMatch) {
        const day = parseInt(mMatch[1] || mMatch[3] || '1', 10);
        const monthIndex = monthNames.findIndex(mn => mMatch[2].toLowerCase().startsWith(mn));
        const year = mMatch[4] ? parseInt(mMatch[4], 10) : now.getFullYear();
        if (monthIndex !== -1 && day >= 1 && day <= 31) {
          const customDate = new Date(year, monthIndex, day);
          dateStr = toLocalISODate(customDate);
        }
      }
    }
  }

  // 6. Title / Description Generation
  let cleanTitle = text
    .replace(/(?:i\s+)?(?:received|spent|paid|bought|add\s+(?:an?\s+)?(?:income|expense)?\s*(?:of)?)/gi, '')
    .replace(/(?:\d[\d,]*(?:\.\d+)?\s*(?:rupees?|rs\.?|inr|bucks|k)?)/gi, '')
    .replace(/\b(?:on|for|from|as|using|via|through|yesterday|today|tomorrow)\b/gi, '')
    .replace(/\b(?:the|my|our|a|an)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading and trailing punctuation (like . , -)
  cleanTitle = cleanTitle.replace(/^[,\.\s\-;:]+|[,\.\s\-;:]+$/g, '').trim();

  if (!cleanTitle || cleanTitle.length < 2) {
    if (category !== 'Others') {
      cleanTitle = category;
    } else if (type === 'income') {
      cleanTitle = 'Income';
    } else {
      cleanTitle = 'Expense';
    }
  } else {
    cleanTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
  }

  if (paymentMethod && !cleanTitle.toLowerCase().includes(paymentMethod.toLowerCase())) {
    cleanTitle = `${cleanTitle} (${paymentMethod})`;
  }

  return {
    amount,
    type,
    typeUnclear,
    category,
    date: dateStr,
    paymentMethod,
    title: cleanTitle,
    confidence: amount !== null && type !== null ? 0.95 : 0.6
  };
}

// ── Receipt OCR Parser ───────────────────────────────────────────────────────
// Designed for raw Tesseract OCR text from physical receipts/bills.
// Handles Indian restaurant bills, retail receipts, utility bills etc.
export interface ParsedReceipt extends ParsedTransaction {
  invoiceNumber: string | null;
  amountUnclear: boolean;
  dateUnclear: boolean;
  rawOcrText: string; // kept for debugging; never saved as title
}

export function parseReceiptOCR(ocrText: string): ParsedReceipt {
  const raw = ocrText;
  const text = ocrText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lower = text.toLowerCase();
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  const foodKeywords = /\b(?:paneer|biryani|roti|curry|masala|naan|dal|rice|chicken|fish|mutton|gulab|jamun|burger|pizza|sandwich|wrap|salad|dosa|idli|vada|thali|restaurant|cafe|diner|eatery|kitchen|dhaba|hotel|food|lunch|dinner|breakfast|snack|beverage|dessert|sweets|chai|tea|coffee|juice|drink|meal|catering)\b/i;

  // ── 1. Invoice / Bill Number / Serial Number ────────────────────────────
  // Capture "Invoice #1304", "Bill No. 42", "Sr No. 007", "Order No: 7" etc.
  let invoiceNumber: string | null = null;
  const invoicePatterns = [
    /(?:invoice|bill|order|receipt|ref|voucher|sr\.?\s*no\.?|sl\.?\s*no\.?|s\.?\s*no\.?|serial\s*no\.?)\s*(?:no\.?|number|#|num\.?|id)?\s*[:#\-]?\s*([a-zA-Z0-9\-]+)/i,
    /#\s*(\d{3,8})\b/,
  ];
  for (const pat of invoicePatterns) {
    const m = text.match(pat);
    if (m && m[1] && !/^(date|time|table|phone|cashier)$/i.test(m[1])) {
      invoiceNumber = m[1];
      break;
    }
  }

  // ── 2. Helper: Clean numeric value parser ────────────────────────────────
  const parseNum = (s: string) => {
    const clean = s.replace(/,/g, '');
    const val = parseFloat(clean);
    return isNaN(val) ? null : val;
  };

  // Convert English number words (including Indian numbering) to numeric value.
  // Supports patterns like "four thousand eight hundred", "four thousand eight hundred only",
  // "rupees four thousand eight hundred only", etc.
  const wordsToNumber = (text: string): number | null => {
    const map: { [key: string]: number } = {
      zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
      ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
      seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
      sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
      lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000
    };
    const clean = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ');
    const tokens = clean.split(/[-\s]+/);
    let total = 0;
    let current = 0;
    let foundAny = false;
    for (const token of tokens) {
      if (token === 'and' || token === 'only' || token === 'rupees' || token === 'rupee' || token === 'rs') continue;
      if (map[token] === undefined) continue;
      foundAny = true;
      const val = map[token];
      if (val === 10000000) {
        current = (current || 1) * 10000000;
        total += current;
        current = 0;
      } else if (val === 100000) {
        current = (current || 1) * 100000;
        total += current;
        current = 0;
      } else if (val === 1000) {
        current = (current || 1) * 1000;
        total += current;
        current = 0;
      } else if (val === 100) {
        current = (current || 1) * 100;
      } else {
        current += val;
      }
    }
    return foundAny ? (total + current || null) : null;
  };
  const extractNumbersFromLine = (line: string): number[] => {
    const matches = line.match(/(?:rs\.?|inr|₹)?\s*(\d[\d,]*(?:\.\d{1,2})?)/gi) || [];
    const nums: number[] = [];
    for (const m of matches) {
      const numMatch = m.match(/(\d[\d,]*(?:\.\d{1,2})?)/);
      if (numMatch) {
        const val = parseNum(numMatch[1]);
        if (val !== null && val > 0) {
          // Exclude invoice number or obvious 4-digit years
          if (invoiceNumber && String(Math.round(val)) === invoiceNumber) continue;
          if (val >= 1990 && val <= 2050 && /20\d\d/.test(m)) continue;
          nums.push(val);
        }
      }
    }
    return nums;
  };

  // Helper to detect table header lines (e.g. DESCRIPTION QTY RATE AMOUNT)
  const isTableHeaderLine = (l: string): boolean => {
    const low = l.toLowerCase();
    const tableWords = ['description', 'particulars', 'item', 'items', 'qty', 'quantity', 'rate', 'price', 'amount', 'sr no', 'sl no', 's.no', 'hsn', 'sac', 'unit price', 'disc', 'discount', 'cgst', 'sgst', 'igst', 'mrp', 'uom'];
    const matchedCount = tableWords.filter(w => new RegExp(`\\b${w}\\b`, 'i').test(low)).length;
    if (matchedCount >= 2) return true;
    if (/^(description|particulars|sr\s*no|sl\s*no|s\.no|item\s*name|items?)\b/i.test(low)) return true;
    return false;
  };

  const isMetadataOrNoiseLine = (l: string): boolean => {
    const low = l.toLowerCase();
    if (/^\d+$/.test(l)) return true;
    if (l.length < 3 || l.length > 55) return true;
    if (/\d{2,4}/.test(l) && /[\/\-\.]/.test(l)) return true; // date line
    if (/^(invoice|bill|receipt|gst|gstin|pan|fssai|cin|tax|total|amount|date|time|order|table|token|cashier|stn|pos|terminal|server|phone|tel|mobile|mob|contact|email|welcome|thank\s*you|customer)\b/i.test(low)) return true;
    if (/\b(?:gstin|fssai|phone|tel|mobile|pincode|road|street|nagar|floor|lane|opp|near)\b/i.test(low)) return true;
    if (isTableHeaderLine(l)) return true;
    // Item line with trailing price (e.g. "Paneer 180.00")
    if (/\b\d+(?:\.\d{2})?\s*$/.test(l)) return true;
    return false;
  };

  // ── 3. Subtotal, Taxes, & Discount Extraction for Reconciliation ────────
  let detectedSubtotal: number | null = null;
  let detectedTaxes: number = 0;
  let detectedDiscount: number = 0;

  // 3a. Search for explicit Subtotal line
  for (const line of lines) {
    const low = line.toLowerCase();
    if (/\b(?:sub\s*total|subtotal)\b/i.test(low)) {
      const nums = extractNumbersFromLine(line);
      if (nums.length > 0) {
        detectedSubtotal = nums[nums.length - 1]; // rightmost is usually the amount column
      }
    }
  }

  // 3b. Fallback: Compute subtotal by summing item line amounts
  // Used when no explicit "Subtotal" row exists (common in Indian restaurant bills).
  // Find table-header line (DESCRIPTION QTY RATE AMOUNT), then sum the rightmost
  // currency amount from each item line until we hit a totals/tax section.
  let detectedItemName: string | null = null;
  let itemArithmeticTotal: number | null = null;

  if (detectedSubtotal === null) {
    const tableWords = ['description', 'particulars', 'item', 'items', 'qty', 'quantity', 'rate', 'price', 'amount'];
    const headerIdx = lines.findIndex(l => {
      const lw = l.toLowerCase();
      return tableWords.filter(w => new RegExp(`\\b${w}\\b`, 'i').test(lw)).length >= 2;
    });

    let tableItemCount = 0;
    if (headerIdx !== -1) {
      let itemTotal = 0;
      let itemCount = 0;
      for (let i = headerIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        const lw = line.toLowerCase();
        // Stop collecting once we reach totals / tax section
        if (/\b(?:total|sub\s*total|tax|cgst|sgst|igst|vat|service\s*charge|gst|discount|tip|amount\s*payable|net\s*payable|round|balance)\b/i.test(lw)) break;
        if (line.length < 4) continue; // skip blank / separator lines
        const nums = extractNumbersFromLine(line);
        if (nums.length === 0) continue;
        const lineAmt = nums[nums.length - 1]; // rightmost value = AMOUNT column
        // Sanity: item amounts should be in a plausible range and not a year
        if (lineAmt < 1 || lineAmt >= 100000) continue;
        if (lineAmt >= 1990 && lineAmt <= 2100 && /20\d\d/.test(line)) continue;
        // If the line has only one number and it looks like a small integer qty, skip
        if (nums.length === 1 && lineAmt < 5 && lineAmt % 1 === 0) continue;
        itemTotal += lineAmt;
        itemCount++;
      }
      tableItemCount = itemCount;
      if (itemCount >= 1 && itemTotal > 0) {
        detectedSubtotal = Math.round(itemTotal * 100) / 100;
      }
    }

    // 3b2. For single-item or handwritten bills, scan for individual item lines and item calculations
    if (tableItemCount <= 1) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lw = line.toLowerCase();
        if (/\b(?:total|sub\s*total|tax|cgst|sgst|gst|invoice|date|phone|mobile|order|bill)\b/i.test(lw)) continue;
        
        const nums = extractNumbersFromLine(line);
        if (nums.length >= 2) {
          // Look for a pair (qty, rate) where qty * rate = amount on this line or product
          for (let j = 0; j < nums.length; j++) {
            for (let k = 0; k < nums.length; k++) {
              if (j === k) continue;
              const q = nums[j];
              const r = nums[k];
              if (q >= 1 && q <= 100 && q % 1 === 0 && r >= 5) {
                const prod = q * r;
                if (nums.includes(prod) || (nums.length === 2 && prod >= 10)) {
                  itemArithmeticTotal = prod;
                  const textMatch = line.replace(/(?:rs\.?|inr|₹)?\s*\d[\d,]*(?:\.\d{1,2})?/gi, '').trim();
                  if (textMatch.length >= 3 && !isTableHeaderLine(textMatch) && !isMetadataOrNoiseLine(textMatch)) {
                    detectedItemName = textMatch;
                  }
                  break;
                }
              }
            }
            if (itemArithmeticTotal !== null) break;
          }
        } else if (nums.length === 0 && line.length >= 4 && !isTableHeaderLine(line) && !isMetadataOrNoiseLine(line)) {
          if (foodKeywords.test(lw) && !detectedItemName) {
            detectedItemName = line.trim();
          }
        }
      }

      if (detectedSubtotal === null && itemArithmeticTotal !== null) {
        detectedSubtotal = itemArithmeticTotal;
      }
    }
  }

  // 3c. Extract Taxes & Discounts (now with known subtotal to repair OCR ₹ misread as '3')
  for (const line of lines) {
    const low = line.toLowerCase();

    // Taxes (CGST, SGST, IGST, VAT, TAX)
    if (/\b(?:cgst|sgst|igst|vat|service\s*tax|gst)\b/i.test(low) && !/\bgstin\b/i.test(low)) {
      const nums = extractNumbersFromLine(line);
      if (nums.length > 0) {
        // Check if an explicit tax percentage is printed on this line, e.g. "2.5%", "5%"
        const rateMatch = line.match(/(?:@\s*)?(\d+(?:\.\d+)?)\s*%/);
        const taxRate = rateMatch ? parseFloat(rateMatch[1]) : null;

        let taxVal: number | null = null;

        if (taxRate !== null && detectedSubtotal !== null) {
          const expectedTaxForLine = Math.round(detectedSubtotal * (taxRate / 100) * 100) / 100;
          // Check if any number in the line matches expectedTaxForLine exactly or after stripping leading misread ₹ digit (e.g. 312.25 -> 12.25)
          for (const n of nums) {
            if (n === taxRate) continue; // skip percentage number
            if (Math.abs(n - expectedTaxForLine) <= 0.05) {
              taxVal = expectedTaxForLine;
              break;
            }
            const nStr = String(n);
            for (let len = 1; len <= 2; len++) {
              const rem = parseFloat(nStr.slice(len));
              if (!isNaN(rem) && Math.abs(rem - expectedTaxForLine) <= 0.05) {
                taxVal = expectedTaxForLine;
                break;
              }
            }
            if (taxVal !== null) break;
          }
          if (taxVal === null) {
            taxVal = expectedTaxForLine;
          }
        } else {
          // Standard candidates
          const candidates = nums.filter(n => n !== 2.5 && n !== 5 && n !== 6 && n !== 9 && n !== 12 && n !== 18 && n !== 28);
          taxVal = candidates.length > 0 ? candidates[candidates.length - 1] : nums[nums.length - 1];
          // If taxVal is > subtotal * 0.35, OCR likely prepended misread ₹ or digit; check unmerged
          if (detectedSubtotal !== null && taxVal > detectedSubtotal * 0.35) {
            const str = String(taxVal);
            for (let len = 1; len <= 2; len++) {
              const rem = parseFloat(str.slice(len));
              if (!isNaN(rem) && rem < detectedSubtotal * 0.35) {
                taxVal = rem;
                break;
              }
            }
          }
        }

        if (taxVal && taxVal < 5000) {
          detectedTaxes += taxVal;
        }
      }
    }

    // Discount
    if (/\b(?:discount|less|disc|offer)\b/i.test(low)) {
      const nums = extractNumbersFromLine(line);
      if (nums.length > 0) {
        detectedDiscount += nums[nums.length - 1];
      }
    }
  }

  detectedTaxes = Math.round(detectedTaxes * 100) / 100;

  // Calculate expected total if subtotal/taxes were identified
  let expectedTotal: number | null = null;
  if (detectedSubtotal !== null) {
    expectedTotal = Math.round((detectedSubtotal + detectedTaxes - detectedDiscount) * 100) / 100;
  }

  // ── 4. Final Amount Extraction ───────────────────────────────────────────
  let amount: number | null = null;
  let amountUnclear = false;

  // Tier 1: Explicit Grand / Net / Final Total labels
  const tier1Patterns = [
    /\b(?:grand\s*total|net\s*total|net\s*payable|amount\s*payable|total\s*payable|payable\s*amount|net\s*amount|final\s*total|total\s*amount\s*due|total\s*bill\s*amount|balance\s*due|rounded?\s*(?:off)?\s*total)\b/i
  ];
  
  // Tier 2: Standard Total labels (excluding subtotal / tax total / qty total)
  const isTier2TotalLine = (l: string) => {
    const low = l.toLowerCase();
    if (!/\btotal\b/i.test(low)) return false;
    if (/\b(?:sub\s*total|subtotal|tax\s*total|total\s*tax|total\s*qty|total\s*items?|total\s*discount)\b/i.test(low)) return false;
    return true;
  };

  // Collect candidate numbers from total line or subsequent line if total label is isolated
  const collectCandidatesFromLineOrNext = (matcher: (line: string) => boolean): number[] => {
    const candidates: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (matcher(line)) {
        let nums = extractNumbersFromLine(line);
        // If the total label is on this line but no number, or only a single digit < 10 (e.g. misread ₹ as '3'),
        // check subsequent lines for the true numeric total
        if (nums.length === 0 || (nums.length === 1 && nums[0] < 10 && nums[0] % 1 === 0)) {
          for (let j = i + 1; j < Math.min(i + 3, lines.length); j++) {
            const nextL = lines[j];
            if (/^(?:thank\s*you|visit\s*again|fssai|gstin|authorized)/i.test(nextL)) break;
            const nextNums = extractNumbersFromLine(nextL);
            if (nextNums.length > 0) {
              nums = [...nums, ...nextNums];
              break;
            }
          }
        }
        // Expand candidates: if any number starts with '3' (misread ₹ symbol, e.g. 3514.50 or 34800), include the stripped amount
        const expandedNums: number[] = [];
        for (const n of nums) {
          expandedNums.push(n);
          const nStr = String(n);
          if (nStr.startsWith('3') && nStr.length >= 4) {
            const stripped = parseFloat(nStr.slice(1));
            if (!isNaN(stripped) && stripped >= 10) {
              expandedNums.push(stripped);
            }
          }
        }
        if (expandedNums.length > 0) candidates.push(...expandedNums);
      }
    }
    return candidates;
  };

  // Check Tier 1 lines first, then Tier 2

  // Try to extract amount written in words (e.g., "Four Thousand Eight Hundred Only" or "Rupees Four Thousand Eight Hundred Only")
  const tryWordsAmount = (): number | null => {
    const patterns = [
      /(?:rupees|rs\.?|amount\s*in\s*words)\s*[:\-]?\s*([a-z\s]+?)(?:\s+only|\.|\n|$)/i,
      /\btotal\s*[:\-]?\s*([a-z\s]+)\b/i,
      /\b([a-z\s]+)\s+only\b/i
    ];
    for (const pat of patterns) {
      const match = text.match(pat);
      if (match && match[1]) {
        const num = wordsToNumber(match[1]);
        if (num !== null && num > 0) return num;
      }
    }
    for (const l of lines) {
      if (/\b(?:rupees|thousand|hundred|lakh|crore)\b/i.test(l)) {
        const num = wordsToNumber(l);
        if (num !== null && num > 0) return num;
      }
    }
    return null;
  };

  const wordAmt = tryWordsAmount();

  // Multi-signal agreement:
  // 1. If words amount and item arithmetic / expected total agree, pick it directly
  if (wordAmt !== null && expectedTotal !== null && Math.abs(wordAmt - expectedTotal) <= 1.05) {
    amount = wordAmt;
  } else if (wordAmt !== null && itemArithmeticTotal !== null && Math.abs(wordAmt - itemArithmeticTotal) <= 1.05) {
    amount = wordAmt;
  }

  let primaryCandidates = collectCandidatesFromLineOrNext(l => tier1Patterns.some(p => p.test(l)));
  if (primaryCandidates.length === 0) {
    primaryCandidates = collectCandidatesFromLineOrNext(isTier2TotalLine);
  }

  if (amount === null && primaryCandidates.length > 0) {
    // A. If expectedTotal matches one of the primary candidates, pick it (exact mathematical match)
    if (expectedTotal !== null) {
      const match = primaryCandidates.find(c => Math.abs(c - expectedTotal!) <= 1.05);
      if (match !== undefined) {
        amount = match;
      }
    }

    // A2. If wordAmt matches one of the primary candidates, pick it
    if (amount === null && wordAmt !== null) {
      const match = primaryCandidates.find(c => Math.abs(c - wordAmt) <= 1.05);
      if (match !== undefined) {
        amount = match;
      }
    }

    // B. Handle Qty-merged amount or misread ₹ (e.g. Total 3 and 514.50 merged as 3514.5)
    if (amount === null && expectedTotal !== null) {
      const unmergedMatch = primaryCandidates.find(c => {
        const str = String(c);
        for (let len = 1; len <= 2; len++) {
          const remainder = parseFloat(str.slice(len));
          if (!isNaN(remainder) && Math.abs(remainder - expectedTotal!) <= 1.05) {
            return true;
          }
        }
        return false;
      });
      if (unmergedMatch !== undefined) {
        amount = expectedTotal;
      }
    }

    // B2. Direct unmerge check against detectedSubtotal even if tax line had slight variance
    if (amount === null && detectedSubtotal !== null) {
      for (const c of primaryCandidates) {
        const str = String(c);
        for (let len = 1; len <= 2; len++) {
          const remainder = parseFloat(str.slice(len));
          if (!isNaN(remainder) && remainder >= detectedSubtotal && remainder <= detectedSubtotal * 1.35) {
            amount = remainder;
            break;
          }
        }
        if (amount !== null) break;
      }
    }

    // C. Filter out quantity integers (e.g. single digit counts like 1, 2, 3) when currency amounts exist
    if (amount === null) {
      const moneyLike = primaryCandidates.filter(c => (c >= 10 || (c % 1 !== 0)) && (!invoiceNumber || String(Math.round(c)) !== invoiceNumber));
      
      if (moneyLike.length > 0) {
        const decimalCandidates = moneyLike.filter(c => (c % 1 !== 0));
        if (decimalCandidates.length > 0) {
          amount = decimalCandidates[decimalCandidates.length - 1]; // rightmost amount column
        } else {
          amount = Math.max(...moneyLike);
        }
      } else {
        // Only small integers like 3 detected on TOTAL line: cross-check with words or item arithmetic
        if (wordAmt !== null) {
          amount = wordAmt;
        } else if (expectedTotal !== null && expectedTotal >= 10) {
          amount = expectedTotal;
        } else {
          amount = null;
          amountUnclear = true;
        }
      }
    }
  } else if (amount === null) {
    if (wordAmt !== null) {
      amount = wordAmt;
    } else if (expectedTotal !== null && expectedTotal > 0) {
      amount = expectedTotal;
      amountUnclear = true;
    } else {
      const allNums = extractNumbersFromLine(text).filter(c => (!invoiceNumber || String(Math.round(c)) !== invoiceNumber) && (c >= 10 || (c % 1 !== 0)));
      if (allNums.length > 0) {
        amount = Math.max(...allNums);
        amountUnclear = true;
      } else {
        amount = null;
        amountUnclear = true;
      }
    }
  }

  // ── 4b. OCR Rupee Repair: Omit leading '3' misread as '₹' ───────────────
  // In Tesseract OCR for Indian bills, the rupee symbol '₹' is frequently misread as the digit '3'.
  // If the extracted amount begins with '3' (e.g. ₹514.50 read as 3514.50, ₹500 read as 3500),
  // omit the leading '3' to restore the true amount.
  if (amount !== null && String(amount).startsWith('3')) {
    const stripped = parseFloat(String(amount).slice(1));
    if (!isNaN(stripped) && stripped >= 1) {
      if (expectedTotal !== null && Math.abs(stripped - expectedTotal) <= 1.05) {
        amount = expectedTotal;
      } else {
        const hasTotalWithLeading3 = lines.some(l => 
          /\b(?:total|grand\s*total|net\s*total|payable|amount|due)\b/i.test(l) && 
          (l.includes('3' + stripped) || l.includes('3 ' + stripped) || new RegExp(`3\\s*${stripped.toString().replace('.', '\\.')}`, 'i').test(l))
        );
        const isDisproportionate = (detectedSubtotal !== null && (amount > detectedSubtotal * 1.5 || (stripped >= detectedSubtotal && stripped <= detectedSubtotal * 1.35))) || (stripped >= 10);
        if (hasTotalWithLeading3 || isDisproportionate) {
          amount = stripped;
        }
      }
    }
  }

  // Safety guard: never set amount to invoice number
  if (invoiceNumber && amount !== null && String(Math.round(amount)) === invoiceNumber) {
    amount = null;
    amountUnclear = true;
  }

  // ── 5. Date Extraction ───────────────────────────────────────────────────
  let dateStr: string | null = null;
  let dateUnclear = false;

  const tryDate = (d: number, m: number, y: number): string | null => {
    let fullY = y;
    if (fullY < 100) {
      fullY = fullY < 50 ? 2000 + fullY : 1900 + fullY;
    }
    if (fullY < 1990 || fullY > 2100) return null;
    if (m < 1 || m > 12) return null;
    if (d < 1 || d > 31) return null;
    const dt = new Date(fullY, m - 1, d);
    if (dt.getMonth() !== m - 1) return null;
    return toLocalISODate(dt);
  };

  // Check labeled date first (e.g. "Date: 8/01/25" or "Dt 24/04/2024")
  const dateLabelMatch = text.match(/(?:date|dt\.?)\s*[:\-]?\s*(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/i);
  if (dateLabelMatch) {
    const [, d, m, y] = dateLabelMatch.map(Number);
    if (y < 100) dateUnclear = true;
    const parsed = tryDate(d, m, y);
    if (parsed) {
      dateStr = parsed;
    } else {
      const parsedB = tryDate(m, d, y);
      if (parsedB) { dateStr = parsedB; dateUnclear = true; }
    }
  }

  // DD/MM/YYYY or DD/MM/YY (Indian format)
  if (!dateStr) {
    const dmyMatch = text.match(/\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/);
    if (dmyMatch) {
      const [, d, m, y] = dmyMatch.map(Number);
      if (y < 100) dateUnclear = true;
      const dateA = tryDate(d, m, y);
      if (dateA) {
        dateStr = dateA;
      } else {
        const dateB = tryDate(m, d, y);
        if (dateB) { dateStr = dateB; dateUnclear = true; }
      }
    }
  }

  // YYYY-MM-DD (ISO format)
  if (!dateStr) {
    const isoMatch = text.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
    if (isoMatch) {
      const [, y, m, d] = isoMatch.map(Number);
      const parsed = tryDate(d, m, y);
      if (parsed) dateStr = parsed;
    }
  }

  // DD MMM YYYY or DD MMMM YYYY (e.g. "24 Apr 2024")
  if (!dateStr) {
    const monthNames = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
    const litMatch = text.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{4})\b/i);
    if (litMatch) {
      const d = parseInt(litMatch[1], 10);
      const mIdx = monthNames.findIndex(mn => litMatch[2].toLowerCase().startsWith(mn));
      const y = parseInt(litMatch[3], 10);
      if (mIdx !== -1) {
        const parsed = tryDate(d, mIdx + 1, y);
        if (parsed) dateStr = parsed;
      }
    }
  }

  if (!dateStr) {
    dateUnclear = true;
    dateStr = toLocalISODate(new Date());
  }

  // ── 6. Category Detection ────────────────────────────────────────────────
  let category: Category = 'Others';
  const travelKeywords = /\b(?:petrol|diesel|fuel|cng|uber|ola|rapido|taxi|cab|auto|metro|bus|train|flight|toll|parking|fastag|indian\s*oil|hpcl|bpcl|shell)\b/i;
  const shoppingKeywords = /\b(?:amazon|flipkart|myntra|mall|store|supermarket|mart|shop|clothes|garment|dress|shoes|footwear|electronics|gadget|appliance|furniture)\b/i;
  const utilityKeywords = /\b(?:electricity|water|gas|wifi|internet|broadband|telecom|recharge|mobile|cylinder|lpg|bescom|cesc|tneb)\b/i;

  if (foodKeywords.test(lower)) {
    category = 'Food';
  } else if (travelKeywords.test(lower)) {
    category = 'Travel';
  } else if (utilityKeywords.test(lower)) {
    category = 'Utilities';
  } else if (shoppingKeywords.test(lower)) {
    category = 'Shopping';
  }

  // ── 7. Title & Merchant Extraction ───────────────────────────────────────

  let merchant: string | null = null;
  for (let i = 0; i < Math.min(8, lines.length); i++) {
    const l = lines[i];
    // Stop searching once we reach the items table header
    if (isTableHeaderLine(l)) break;
    if (isMetadataOrNoiseLine(l)) continue;
    
    const lettersCount = (l.match(/[a-zA-Z]/g) || []).length;
    if (lettersCount > l.length * 0.4) {
      merchant = l.trim().replace(/\s+/g, ' ');
      break;
    }
  }

  // Clean and format merchant and title
  const toTitleCase = (s: string) => s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.substr(1).toLowerCase());
  const cleanMerchant = merchant ? toTitleCase(merchant) : null;
  const merchantShort = cleanMerchant ? cleanMerchant.replace(/\s+(?:and\s+catering\s+service|catering\s+service|pvt\s+ltd|ltd)\b/i, '').trim() : null;
  const cleanItem = detectedItemName ? toTitleCase(detectedItemName) : null;

  let title: string;
  if (cleanItem && (merchantShort || cleanMerchant)) {
    title = `${cleanItem} - ${merchantShort || cleanMerchant}`;
  } else if (cleanMerchant) {
    title = invoiceNumber ? `${cleanMerchant} - Invoice #${invoiceNumber}` : cleanMerchant;
  } else if (cleanItem) {
    title = invoiceNumber ? `${cleanItem} - Invoice #${invoiceNumber}` : cleanItem;
  } else {
    const baseCategory = category !== 'Others' ? category : 'Bill';
    title = invoiceNumber ? `${baseCategory} - Invoice #${invoiceNumber}` : `${baseCategory} Bill`;
  }

  // ── 8. Payment Method ────────────────────────────────────────────────────
  let paymentMethod: ParsedTransaction['paymentMethod'] | undefined;
  if (/\b(upi|gpay|google pay|phonepe|paytm|bhim)\b/i.test(lower)) {
    paymentMethod = 'UPI';
  } else if (/\bcash\b/i.test(lower)) {
    paymentMethod = 'Cash';
  } else if (/\bcredit card|cc\b/i.test(lower)) {
    paymentMethod = 'Credit Card';
  } else if (/\bdebit card|dc\b/i.test(lower)) {
    paymentMethod = 'Debit Card';
  } else if (/\bnet banking|netbanking|bank transfer|neft|imps|rtgs\b/i.test(lower)) {
    paymentMethod = 'Net Banking';
  }

  return {
    amount,
    type: 'expense',
    typeUnclear: false,
    category,
    date: dateStr,
    paymentMethod,
    title,
    confidence: amount !== null && !amountUnclear ? 0.95 : 0.65,
    invoiceNumber,
    amountUnclear,
    dateUnclear,
    rawOcrText: raw
  };
}


export function parseReminderNLP(input: string): ParsedReminder {
  const text = input.trim();
  const lower = text.toLowerCase();
  const now = new Date();

  // 1. Recurrence
  let recurrence: ParsedReminder['recurrence'] = 'none';
  if (/every\s*month|monthly|first\s*day\s*of\s*every\s*month|each\s*month/i.test(lower)) {
    recurrence = 'monthly';
  } else if (/every\s*week|weekly/i.test(lower)) {
    recurrence = 'weekly';
  } else if (/every\s*day|daily/i.test(lower)) {
    recurrence = 'daily';
  } else if (/every\s*year|yearly|annually/i.test(lower)) {
    recurrence = 'yearly';
  }

  // 2. Time Extraction
  let timeStr: string | undefined;
  const timeRegex = /(?:at\s*)?(\b\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;
  const timeMatch = lower.match(timeRegex);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const meridian = timeMatch[3].toLowerCase();
    if (meridian === 'pm' && hours < 12) hours += 12;
    if (meridian === 'am' && hours === 12) hours = 0;
    timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  } else {
    const hr24Match = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (hr24Match) {
      timeStr = `${hr24Match[1].padStart(2, '0')}:${hr24Match[2]}`;
    }
  }

  // 3. Due Date Extraction
  let dueDate = toLocalISODate(now);
  let isAmbiguous = false;
  let ambiguityReason: string | undefined;

  if (/first\s*day\s*of\s*(?:every\s*month|next\s*month|the\s*month)/i.test(lower)) {
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    dueDate = toLocalISODate(nextMonth);
  } else if (/\btomorrow\b/i.test(lower)) {
    const tmrw = new Date(now);
    tmrw.setDate(now.getDate() + 1);
    dueDate = toLocalISODate(tmrw);
  } else if (/\btoday\b/i.test(lower)) {
    dueDate = toLocalISODate(now);
  } else {
    const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const monthRegex = /(?:on\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s*(\d{4}))?/i;
    const mMatch = lower.match(monthRegex);
    if (mMatch) {
      const day = parseInt(mMatch[1] || mMatch[3] || '1', 10);
      const monthIndex = monthNames.findIndex(mn => mMatch[2].toLowerCase().startsWith(mn));
      let year = mMatch[4] ? parseInt(mMatch[4], 10) : now.getFullYear();
      if (monthIndex < now.getMonth() && !mMatch[4]) {
        year += 1;
      }
      if (monthIndex !== -1 && day >= 1 && day <= 31) {
        const targetDate = new Date(year, monthIndex, day);
        dueDate = toLocalISODate(targetDate);
      }
    } else if (!/every\s*month|monthly|every\s*day|daily/i.test(lower)) {
      isAmbiguous = true;
      ambiguityReason = 'Due date was not explicitly mentioned. Defaulted to today.';
    }
  }

  // 4. Amount Extraction (strictly require currency words or symbols)
  let amount: number | null = null;
  const amtMatch = lower.match(/(?:(?:rs\.?|inr|₹|amount\s+of)\s*)(\d[\d,]*(?:\.\d+)?)/i)
    || lower.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr)\b/i);
  if (amtMatch) {
    const parsed = parseFloat(amtMatch[1].replace(/,/g, ''));
    if (!isNaN(parsed) && parsed > 0) {
      amount = parsed;
    }
  }

  // 5. Category Mapping for Reminders
  let category = 'Utilities';
  if (/rent|maintenance|lease|housing|flat|society/i.test(lower)) {
    category = 'Housing';
  } else if (/electricity|power|bescom|tneb|water|gas|cylinder/i.test(lower)) {
    category = 'Utilities';
  } else if (/internet|wifi|broadband|telecom|airtel|jio|phone|recharge|mobile/i.test(lower)) {
    category = 'Internet';
  } else if (/netflix|prime|hotstar|spotify|youtube|subscription|membership/i.test(lower)) {
    category = 'Subscriptions';
  } else if (/credit\s*card|loan|emi|mortgage|interest/i.test(lower)) {
    category = 'Credit Card';
  } else {
    category = 'Others';
  }

  // 6. Title Extraction
  let title = text
    .replace(/(?:remind\s*me\s*(?:to|about)?)/gi, '')
    .replace(/(?:at\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/gi, '')
    .replace(/(?:on\s*(?:the\s*)?(?:first\s*day\s*of\s*)?(?:every\s*month|next\s*month|tomorrow|today|\d{1,2}(?:st|nd|rd|th)?\s*[a-z]+|[a-z]+\s*\d{1,2}(?:st|nd|rd|th)?))/gi, '')
    .replace(/(?:tomorrow|today|every\s*month|monthly|weekly|daily)/gi, '')
    .replace(/(?:(?:rs\.?|inr|₹)\s*\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*(?:rupees?|rs\.?|inr)?)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Clean leading prepositions and articles
  title = title.replace(/^(?:the|my|our|to\s*pay|pay|about|for)\s+/i, '').trim();
  // Strip trailing punctuation
  title = title.replace(/^[,\.\s\-;:]+|[,\.\s\-;:]+$/g, '').trim();

  if (!title || title.length < 3) {
    if (/electricity/i.test(lower)) title = 'Electricity Bill';
    else if (/rent/i.test(lower)) title = 'Rent';
    else if (/loan/i.test(lower)) title = 'Loan Payment';
    else if (/wifi|internet/i.test(lower)) title = 'Internet Bill';
    else title = 'Scheduled Bill';
  } else {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  if (recurrence !== 'none') {
    title = `${title} (${recurrence.charAt(0).toUpperCase() + recurrence.slice(1)})`;
  }

  return {
    title,
    amount,
    category,
    dueDate,
    time: timeStr,
    recurrence,
    isAmbiguous,
    ambiguityReason,
    confidence: title ? 0.9 : 0.5
  };
}

// ── Goal NLP Parser ──────────────────────────────────────────────────────────
export function parseGoalNLP(input: string): ParsedGoal {
  const text = input.trim();
  const lower = text.toLowerCase();

  // 1. Initial saved amount (e.g. "already saved 5000", "have saved 5000", "current 5000")
  let current = 0;
  const savedMatch = lower.match(/(?:already\s+saved|have\s+(?:already\s+)?saved|saved|starting\s+with|current(?:\s+savings)?)\s*(?:of)?\s*(?:(?:rs\.?|inr|₹)\s*)?(\d[\d,]*(?:\.\d+)?)/i);
  if (savedMatch) {
    const parsed = parseFloat(savedMatch[1].replace(/,/g, ''));
    if (!isNaN(parsed) && parsed >= 0) {
      current = parsed;
    }
  }

  // 2. Target amount
  let target: number | null = null;
  // Look for target amount specifically (e.g. "save 50000 rupees", "goal of 100000 rupees", "save 20000")
  const targetMatch = lower.match(/(?:save|goal\s*(?:of)?|target\s*(?:of)?)\s*(?:(?:rs\.?|inr|₹)\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k\b|rupees?|rs\.?|inr)?/i);
  if (targetMatch) {
    const isK = /k\b/i.test(targetMatch[0]);
    const parsed = parseFloat(targetMatch[1].replace(/,/g, '')) * (isK ? 1000 : 1);
    if (!isNaN(parsed) && parsed > 0) {
      target = parsed;
    }
  }

  // Fallback: extract all numbers and pick the one that is not current
  if (target === null) {
    const allNumbers = [...lower.matchAll(/\b(\d[\d,]*(?:\.\d+)?)\s*(?:k\b|rupees?|rs\.?|inr)?/gi)]
      .map(m => {
        const isK = /k\b/i.test(m[0]);
        return parseFloat(m[1].replace(/,/g, '')) * (isK ? 1000 : 1);
      })
      .filter(n => !isNaN(n) && n > 0 && n !== current && n > 1900 && n < 2100 ? false : true); // avoid years like 2026, 2027

    if (allNumbers.length > 0) {
      target = Math.max(...allNumbers);
    }
  }

  // 3. Deadline / Target date (e.g. "by March 2027", "by December 2026", "by 2027")
  let deadline: string | undefined;
  const deadlineMatch = text.match(/\bby\s+([A-Za-z]+(?:\s+\d{4})?|\d{4})\b/i);
  if (deadlineMatch) {
    deadline = deadlineMatch[1].trim();
  } else {
    // Relative: "in 6 months", "in a year"
    const inMonthsMatch = lower.match(/\bin\s+(\d+)\s*months?\b/i);
    if (inMonthsMatch) {
      const months = parseInt(inMonthsMatch[1], 10);
      const targetDate = new Date();
      targetDate.setMonth(targetDate.getMonth() + months);
      deadline = targetDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    }
  }

  // 4. Goal Title / Name
  let title = text
    .replace(/(?:create|set|add|i\s+want\s+to\s+save)\s+(?:an?\s+)?(?:goal\s+)?(?:to\s+save\s+)?/gi, '')
    .replace(/(?:(?:rs\.?|inr|₹)\s*\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*(?:rupees?|rs\.?|inr|k)?)/gi, '')
    .replace(/(?:and\s+i\s+have\s+already\s+saved.*|already\s+saved.*)/gi, '')
    .replace(/\bby\s+[A-Za-z]+(?:\s+\d{4})?|\bby\s+\d{4}/gi, '')
    .replace(/\b(?:for\s+an?|for|of)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Clean punctuation
  title = title.replace(/^[,\.\s\-;:]+|[,\.\s\-;:]+$/g, '').trim();

  if (!title || title.length < 2) {
    if (/laptop/i.test(lower)) title = 'Laptop';
    else if (/vacation|trip|holiday/i.test(lower)) title = 'Vacation';
    else if (/emergency/i.test(lower)) title = 'Emergency Fund';
    else if (/phone|mobile/i.test(lower)) title = 'New Phone';
    else if (/car|vehicle|bike/i.test(lower)) title = 'Vehicle Purchase';
    else title = 'New Goal';
  } else {
    // Capitalize title
    title = title.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  const isAmbiguous = target === null || target <= 0;
  const ambiguityReason = isAmbiguous ? 'Target savings amount was not specified or is invalid.' : undefined;

  return {
    title,
    target,
    current,
    deadline,
    isAmbiguous,
    ambiguityReason,
    confidence: target !== null ? 0.9 : 0.5
  };
}

// ── Budget NLP Parser ────────────────────────────────────────────────────────
export function parseBudgetNLP(input: string): ParsedBudget {
  const text = input.trim();
  const lower = text.toLowerCase();

  // 1. Category extraction
  let category: Category = 'Others';
  let isTotalBudget = false;

  if (/\b(?:total|overall|all|entire)\b/i.test(lower) || /\btotal\s+monthly\s+budget\b/i.test(lower)) {
    isTotalBudget = true;
    category = 'Others';
  } else if (/food|grocery|groceries|dining|restaurant|snack|lunch|dinner/i.test(lower)) {
    category = 'Food';
  } else if (/transport|travel|petrol|fuel|commute|cab|taxi|uber|ola/i.test(lower)) {
    category = 'Travel';
  } else if (/entertainment|movie|cinema|fun|party|streaming|netflix/i.test(lower)) {
    category = 'Entertainment';
  } else if (/shopping|clothes|apparel|electronics|gadget|mall/i.test(lower)) {
    category = 'Shopping';
  } else if (/utility|utilities|bill|bills|electricity|water|wifi|internet/i.test(lower)) {
    category = 'Utilities';
  } else if (/salary/i.test(lower)) {
    category = 'Salary';
  } else if (/investment|mutual\s*fund|sip|stocks|gold/i.test(lower)) {
    category = 'Investment';
  }

  // 2. Budget limit extraction
  let limit: number | null = null;
  const kMatch = lower.match(/(?:(?:rs\.?|inr|₹)\s*)?(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    limit = parseFloat(kMatch[1]) * 1000;
  } else {
    const amtMatch = lower.match(/(?:(?:to|of|budget\s*(?:to|of)?)\s*(?:(?:rs\.?|inr|₹)\s*)?)(\d[\d,]*(?:\.\d+)?)/i)
      || lower.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr)\b/i);
    if (amtMatch) {
      const parsed = parseFloat(amtMatch[1].replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0) {
        limit = parsed;
      }
    } else {
      // Find standalone number not year
      const numMatch = lower.match(/\b(\d[\d,]*(?:\.\d+)?)\b(?!\s*(?:st|nd|rd|th|am|pm))/i);
      if (numMatch) {
        const parsed = parseFloat(numMatch[1].replace(/,/g, ''));
        if (!isNaN(parsed) && parsed > 0 && !(parsed >= 2025 && parsed <= 2030)) {
          limit = parsed;
        }
      }
    }
  }

  // 3. Period extraction
  let period = 'This Month';
  if (/this\s*month/i.test(lower)) {
    period = 'This Month';
  } else if (/monthly|every\s*month/i.test(lower)) {
    period = 'Monthly';
  } else {
    // Specific month year: e.g. "November 2026", "Dec 2026"
    const periodMatch = text.match(/\b(?:for\s+)?(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+(\d{4}))?\b/i);
    if (periodMatch) {
      period = `${periodMatch[1]} ${periodMatch[2] || new Date().getFullYear()}`;
    }
  }

  // 4. Action intent
  let action: ParsedBudget['action'] = 'set';
  if (/increase|raise|bump|boost|update/i.test(lower)) {
    action = 'update';
  } else if (/create|new|add/i.test(lower)) {
    action = 'create';
  } else {
    action = 'set';
  }

  const isAmbiguous = limit === null || limit <= 0;
  const ambiguityReason = isAmbiguous ? 'Budget amount limit was not specified or is invalid.' : undefined;

  return {
    category,
    limit,
    period,
    action,
    isTotalBudget,
    isAmbiguous,
    ambiguityReason,
    confidence: limit !== null ? 0.9 : 0.5
  };
}

