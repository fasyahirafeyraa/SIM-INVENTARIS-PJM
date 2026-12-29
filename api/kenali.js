export default async function handler(req, res) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent";
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [
        { text: 'Kenali barang utama pada foto. Jawab dalam JSON: {"nama":"","kategori":""} dengan bahasa Indonesia.' },
        { inline_data: { mime_type: "image/jpeg", data: req.body.foto } }
      ] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });
  const data = await r.json();
  if (!r.ok) return res.status(r.status).json(data);
  res.json(JSON.parse(data.candidates[0].content.parts[0].text));
}