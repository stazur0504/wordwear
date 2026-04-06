import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

const STYLE_PROMPTS = {
  'bright-friendly': '明るくフレンドリーなスタイル。温かみがあり、カジュアルで親しみやすい言葉遣い。「ね」「よ」「ね〜」「だよ」「だね」などの友好的な語尾を積極的に使い、ポジティブなエネルギーを表現する。',
  'polite-respectful': '丁寧な敬語スタイル。フォーマルで礼儀正しい言葉遣い。です/ます形と「〜でございます」「〜していただく」などの敬語表現を適切に使い、相手への敬意を十分に示す。',
  'old-pompous': '古めかしく尊大なスタイル。「〜であるぞ」「〜ではないか」「〜なるものよ」などの古風な日本語表現と、権威的で威厳のある言い回しを使う。やや傲慢で格式ばった雰囲気を醸し出す。',
  'sarcastic': '皮肉屋スタイル。表面上は丁寧に見えながら、実は嫌みや遠回しな批判を込めた言い方をする。「さすがですね（棒）」のような感じで、読む人がクスっとするような皮肉を効かせる。',
  'poetic-emo': '詩的でエモーショナルなスタイル。感情豊かで美しい表現を使い、叙情的で深みのある言葉を選ぶ。まるで詩や文学のような、情景が浮かぶ繊細な日本語で表現する。',
  'emotional': '感情全開スタイル。極めて感情的で大げさな表現を使う。「！！！」を多用し、「もう〜〜〜！！！」「信じられない！！」「最高すぎる！！！」のような、感情を爆発させたドラマチックな言い回し。',
  'humorous': 'ユーモラスなスタイル。面白くて遊び心がある言葉遣い。ダジャレや言葉遊びを積極的に取り入れ、くすっと笑えるような軽快な文章にする。',
};

const GENDER_PROMPTS = {
  'feminine': '女性的な話し方。「わ」「の」「かしら」「のよ」「だわ」「てよ」「ですわ」など、女性語尾を自然に使う。',
  'neutral': '中性的・ニュートラルな話し方。性別を感じさせない、誰でも自然に使える表現を選ぶ。',
  'masculine': '男性的な話し方。「だ」「ぞ」「だろ」「ぜ」「俺」「だよな」など、男性語尾や男性的な表現を自然に使う。',
};

app.post('/api/convert', async (req, res) => {
  const { text, style, genderTone, apiKey } = req.body;

  if (!text?.trim()) {
    return res.status(400).json({ error: 'テキストを入力してください。' });
  }
  if (!style || !STYLE_PROMPTS[style]) {
    return res.status(400).json({ error: '有効なスタイルを選択してください。' });
  }
  if (!genderTone || !GENDER_PROMPTS[genderTone]) {
    return res.status(400).json({ error: '有効なジェンダートーンを選択してください。' });
  }

  const resolvedApiKey = apiKey?.trim() || process.env.ANTHROPIC_API_KEY;
  if (!resolvedApiKey) {
    return res.status(400).json({ error: 'APIキーが設定されていません。APIキーを入力するか、ANTHROPIC_API_KEY環境変数を設定してください。' });
  }

  const client = new Anthropic({ apiKey: resolvedApiKey });

  const systemPrompt = `あなたは日本語の表現スタイルの専門家です。英語のテキストを、指定されたスタイルとジェンダートーンに完全に合わせた自然な日本語に翻訳します。

【スタイル】
${STYLE_PROMPTS[style]}

【ジェンダートーン】
${GENDER_PROMPTS[genderTone]}

【翻訳のルール】
- 原文の意味・情報を正確に伝えながら、指定されたスタイルとジェンダートーンを徹底的に反映させる
- 日本語の翻訳のみを出力し、説明・注釈・原文の引用は一切加えない
- スタイルが自然に滲み出るよう、単なる直訳ではなく意訳・昇華を積極的に行う
- 文脈に応じて複数の文に分けたり、語順を変えたりしても構わない`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    const stream = client.messages.stream({
      model: 'claude-opus-4-6',
      max_tokens: 2048,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: `次の英語テキストを翻訳してください:\n\n${text}`,
        },
      ],
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        res.write(`data: ${JSON.stringify({ chunk: event.delta.text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    console.error('Claude API error:', err.message);
    const message = err.status === 401
      ? 'APIキーが無効です。正しいキーを入力してください。'
      : err.status === 429
      ? 'リクエストが多すぎます。しばらく待ってから再試行してください。'
      : `エラーが発生しました: ${err.message}`;

    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    }
  }
});

app.listen(port, () => {
  console.log(`\n✨ Wordwear is running at http://localhost:${port}\n`);
});
