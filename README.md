# n8n-nodes-steadyprint

This is an n8n community node for [Steadyprint](https://steadyprint.eu), an API that turns HTML into PDF. Use it in your
workflows to make ordinary PDFs, PDF/A for archives, accessible PDF/UA, and Factur-X, ZUGFeRD and XRechnung e-invoices.

[n8n](https://n8n.io/) is a workflow automation platform.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Usage](#usage) ·
[With an AI agent](#with-an-ai-agent) · [Example workflow](#example-workflow) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n documentation,
and enter `n8n-nodes-steadyprint` as the name of the package.

Until n8n has verified the package, n8n 3 installs it only when the environment variable
`N8N_UNVERIFIED_PACKAGES_ENABLED` is `true`.

## Operations

- **Create PDF**: turn HTML into an ordinary PDF, version 1.4 to 2.0, or into PDF/A for archives.
- **Create E-Invoice**: turn the HTML of an invoice and its XML into one Factur-X, ZUGFeRD or XRechnung file.
- **Create Accessible PDF**: turn HTML into PDF/UA. The output also says what the HTML lacks for it, such as an alt text.

## Credentials

You need an API key from Steadyprint.

1. Sign up in the [developer portal](https://developers.steadyprint.eu/signup). The plan Trial is free, and has 5 renders.
2. Under **My account**, open the menu in the row of your plan, choose **Show keys**, and copy the primary key.
3. In n8n, create a credential of the type **Steadyprint API** and paste the key into **API Key**.

n8n tests the key when you save it. The test does not use a render of your plan.

## Usage

- The HTML is text, such as an expression with the output of an **HTML** node, or a file of the input item. Choose which in
  **HTML Source**.
- Images, fonts and styles must be inside the HTML. Nothing is fetched from other addresses, and scripts are not run.
- The PDF is put in the binary field that **Put Output File in Field** names. Send it on with a node such as **Send Email** or
  **Google Drive**.
- The XML of an invoice is a Cross Industry Invoice. It is put into the PDF as it is, and not checked. Choose the profile it
  is written in.
- An accessible PDF gives `accessibility` in the output. The `verdict` is `passed`, `check` or `failed`, and `findings` names
  what the HTML lacks, with how many and which:

  ```json
  { "verdict": "failed", "findings": [{ "check": "alt", "count": 2, "places": [1, 4] }] }
  ```

  Turn on **Stop If Not Accessible** to get no PDF for a document that would be `failed`.
- When the service is full, the node sends the document again, twice. For many documents at a time, also turn on **Retry On
  Fail** in the settings of the node.

## With an AI agent

There are two ways.

**Steadyprint after the agent**, when you want the file. The agent writes the HTML, and the next node makes the PDF:

1. In the **AI Agent** node, add the option **System Message**: `Answer with one complete HTML document and nothing else: no
   explanation and no code fences.`
2. Add Steadyprint after it, and set **HTML** to the expression `{{ $json.output }}`.

The PDF is then in the output of the Steadyprint node, for you to open or to send on.

**Steadyprint as a tool of the agent**, when the agent is to decide whether to make a PDF. Let the model fill in **HTML**. The agent is
told the name and the size of the file, but n8n does not show a file that a tool made, and does not give it to the next node.

## Example workflow

Copy this, and paste it into an empty workflow in n8n. It makes a PDF/A of a small invoice. Choose your credential in the
Steadyprint node before you run it.

```json
{
  "nodes": [
    {
      "id": "1",
      "name": "When clicking Execute",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [0, 0],
      "parameters": {}
    },
    {
      "id": "2",
      "name": "Steadyprint",
      "type": "n8n-nodes-steadyprint.steadyprint",
      "typeVersion": 1,
      "position": [220, 0],
      "parameters": {
        "operation": "createPdf",
        "html": "<html lang=\"en\"><title>Invoice 1042</title><style>@page { size: A4; margin: 2cm }</style><h1>Invoice 1042</h1><p>To pay: €120.00</p></html>",
        "format": "variant=a-2b",
        "options": { "fileName": "invoice-1042.pdf" }
      }
    }
  ],
  "connections": {
    "When clicking Execute": { "main": [[{ "node": "Steadyprint", "type": "main", "index": 0 }]] }
  }
}
```

## Compatibility

Tested with n8n 3.7.9.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- Steadyprint: [Getting started](https://steadyprint.eu/getting-started/) · [E-invoices](https://steadyprint.eu/factur-x-zugferd/) ·
  [Accessible PDF](https://steadyprint.eu/accessible-pdf/) · [CSS support](https://steadyprint.eu/css-paged-media/)

## Licence

[MIT](LICENSE)
