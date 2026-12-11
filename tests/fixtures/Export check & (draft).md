# Export check & (draft)

Use this document for the PDF, HTML, and print checks. The [features](#features)
anchor stays local. [Another Markdown file](../../HELP.md) becomes plain text.

[External documentation](https://example.com/docs) gets a printed URL.
The URL itself, <https://example.com/>, must not be repeated on paper.

## Images

![Local illustration](export-image.svg)

![Missing illustration](missing-export-image.png)

![Oversized illustration](oversized-export-image.png)

![Remote badge](https://img.shields.io/badge/export-check-grey)

## Features

| Feature | Expected result |
| --- | --- |
| Tables | Hairline rules and intact rows |
| Code | Long lines wrap on paper |
| Footnotes | Numbered references and a readable note |

Inline math: $E = mc^2$.

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

> [!NOTE]
> A note should remain together on a page.

> [!TIP]
> A tip uses a quiet label.

> [!IMPORTANT]
> Important information stays readable.

> [!WARNING]
> A warning has no decorative fill.

> [!CAUTION]
> A caution uses a hairline rule.

A footnote reference.[^export]

[^export]: This note must appear in the export, with its working back link.

```javascript
const file = 'C:/Docs & notes (draft)/README.md';
const longLine = 'This intentionally long code line should wrap rather than being clipped at the printable edge of a page: 0123456789 0123456789 0123456789 0123456789 0123456789 0123456789 0123456789';
console.log(file, longLine);
```

```mermaid
flowchart LR
  A[Read] --> B[Export]
  B --> C[Share]
```

## Malicious input

These samples must stay literal text or be removed. None should execute.

<script>window.__glanceAttack = true</script>

<img src="missing.png" onerror="window.__glanceAttack = true">

<a href="javascript:window.__glanceAttack=true">unsafe link</a>

[Unsafe Markdown link](javascript:alert(1))

<iframe srcdoc="<script>window.__glanceAttack=true</script>"></iframe>

```mermaid
flowchart LR
  A["<img src=x onerror=alert(1)>"] --> B["<script>alert(1)</script>"]
```

## Longer content

Copy the following section a few times if you want extra page-break boundaries.

```text
Long code line 1: this block may continue onto another page.
Long code line 2: this block may continue onto another page.
Long code line 3: this block may continue onto another page.
Long code line 4: this block may continue onto another page.
Long code line 5: this block may continue onto another page.
Long code line 6: this block may continue onto another page.
Long code line 7: this block may continue onto another page.
Long code line 8: this block may continue onto another page.
Long code line 9: this block may continue onto another page.
Long code line 10: this block may continue onto another page.
Long code line 11: this block may continue onto another page.
Long code line 12: this block may continue onto another page.
Long code line 13: this block may continue onto another page.
Long code line 14: this block may continue onto another page.
Long code line 15: this block may continue onto another page.
Long code line 16: this block may continue onto another page.
Long code line 17: this block may continue onto another page.
Long code line 18: this block may continue onto another page.
Long code line 19: this block may continue onto another page.
Long code line 20: this block may continue onto another page.
Long code line 21: this block may continue onto another page.
Long code line 22: this block may continue onto another page.
Long code line 23: this block may continue onto another page.
Long code line 24: this block may continue onto another page.
Long code line 25: this block may continue onto another page.
Long code line 26: this block may continue onto another page.
Long code line 27: this block may continue onto another page.
Long code line 28: this block may continue onto another page.
Long code line 29: this block may continue onto another page.
Long code line 30: this block may continue onto another page.
Long code line 31: this block may continue onto another page.
Long code line 32: this block may continue onto another page.
Long code line 33: this block may continue onto another page.
Long code line 34: this block may continue onto another page.
Long code line 35: this block may continue onto another page.
Long code line 36: this block may continue onto another page.
Long code line 37: this block may continue onto another page.
Long code line 38: this block may continue onto another page.
Long code line 39: this block may continue onto another page.
Long code line 40: this block may continue onto another page.
Long code line 41: this block may continue onto another page.
Long code line 42: this block may continue onto another page.
Long code line 43: this block may continue onto another page.
Long code line 44: this block may continue onto another page.
Long code line 45: this block may continue onto another page.
```

### Section 1

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 2

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 3

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 4

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 5

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 6

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 7

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 8

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 

### Section 9

Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. Readable prose tests pagination and keeps the heading with its first paragraph. 
