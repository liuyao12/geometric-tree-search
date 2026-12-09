// Exact determinant of a one-component closed braid, computed from Fox colourings.
function determinant(rows) {
  // Bareiss elimination keeps the entries integral even when a cofactor exceeds 2^53.
  if (!rows.length) return 1n;
  let previous = 1n, sign = 1n;
  for (let k = 0; k < rows.length - 1; k++) {
    const pivotRow = rows.findIndex((row, i) => i >= k && row[k] !== 0n);
    if (pivotRow < 0) return 0n;
    if (pivotRow !== k) {
      [rows[k], rows[pivotRow]] = [rows[pivotRow], rows[k]];
      sign = -sign;
    }
    const pivot = rows[k][k];
    for (let i = k + 1; i < rows.length; i++) {
      for (let j = k + 1; j < rows.length; j++) {
        rows[i][j] = (pivot * rows[i][j] - rows[i][k] * rows[k][j]) / previous;
      }
    }
    previous = pivot;
  }
  return sign * rows.at(-1).at(-1);
}

export function braidDeterminant(spec) {
  const {strands, braid} = spec ?? {};
  if (!Number.isInteger(strands) || strands < 1 || strands > 97 ||
      !Array.isArray(braid) || braid.length > 96) {
    throw Error("Use 1 to 97 strands and at most 96 braid letters.");
  }
  const positions = Array.from({length: strands}, (_, i) => i);
  const paths = positions.map(() => []);
  for (const [i, letter] of braid.entries()) {
    if (!Number.isInteger(letter) || letter === 0 || Math.abs(letter) >= strands) {
      throw Error("Every generator must be a nonzero integer of magnitude below the strand count.");
    }
    const column = Math.abs(letter) - 1;
    const left = positions[column], right = positions[column + 1];
    const visit = Math.sign(letter) * (i + 1);
    paths[left].push(visit);
    paths[right].push(-visit);
    positions[column] = right;
    positions[column + 1] = left;
  }

  const visits = [];
  let top = 0, strandsVisited = 0;
  do {
    visits.push(...paths[top]);
    top = positions.indexOf(top);
    strandsVisited++;
  } while (top !== 0);
  if (strandsVisited !== strands) throw Error("This braid closes to a link with multiple components.");
  const n = braid.length;
  if (n <= 1) return 1n;
  const rows = Array.from({length: n}, () => Array(n).fill(0n));
  // Traverse the oriented knot. Each negative visit begins the next arc.
  let arc = -visits.findLast(v => v < 0) - 1;
  for (const visit of visits) {
    const site = Math.abs(visit) - 1;
    if (visit > 0) {
      rows[site][arc] += 2n;
    } else {
      rows[site][arc]--;
      rows[site][site]--;
      arc = site;
    }
  }
  const value = determinant(rows.slice(0, -1).map(row => row.slice(0, -1)));
  return value < 0n ? -value : value;
}

function comparisonForm(mount) {
  const form = document.createElement("form");
  const heading = document.createElement("h3");
  heading.textContent = "Compare two closed braids";
  const help = document.createElement("p");
  help.textContent = "Enter the strand counts and signed braid words. You can test whether the knots differ even before finding a path.";
  const fields = ["First braid", "Second braid"].map((title, i) => {
    const label = document.createElement("label");
    label.textContent = title;
    const input = document.createElement("input");
    input.type = "text";
    input.spellcheck = false;
    input.value = JSON.stringify({strands: 2, braid: Array(i ? 3 : 5).fill(1)});
    label.append(input);
    return {label, input};
  });
  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Compare determinants";
  const output = document.createElement("p");
  output.setAttribute("role", "status");
  form.className = "braid-comparison";
  form.append(heading, help, ...fields.map(f => f.label), button, output);
  form.addEventListener("input", () => { output.replaceChildren(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const [a, b] = fields.map(({label, input}) => {
        try { return braidDeterminant(JSON.parse(input.value)); }
        catch (e) { throw Error(label.firstChild.textContent + ": " + e.message); }
      });
      const tex = number => "\\(" + number + "\\)";
      const evidence = a === b ? "Both determinants equal " + tex(a) + ". This test leaves equivalence unresolved."
        : "The determinants are " + tex(a) + " and " + tex(b) + ". The knots are inequivalent, so their Gordian distance is at least one.";
      output.textContent = evidence;
      window.MathJax?.typesetPromise?.([output]).catch(() => {});
    } catch (e) {
      output.textContent = e.message;
    }
  });
  mount.append(form);
}

if (typeof document !== "undefined") {
  const mount = document.getElementById("compare-braids");
  if (mount) comparisonForm(mount);
}
