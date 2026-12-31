<img src="icons/128.png" width="72" alt="Clickbait Shield logo">

# Clickbait Shield for YouTube

A Chrome extension that protects you from clickbait in YouTube search. It hides the thumbnails and tells you what each video is really about, using the video's transcript instead of its description. Use Gemini, Claude, or an AI running on your own computer.

I made it because I kept getting distracted: I'd search for one video and end up scrolling through results designed to make me click.

<!-- Drag your demo video here while editing this file on GitHub -->

## What it does

- Hides thumbnails, Shorts, ads and hover previews on the search page
- Shows each video's mood, a short summary and 2 or 3 specific points
- Tells you when a video doesn't deliver what its title promises
- Stops the list at 8 results, with a "Show more" button instead of endless scroll
- Writes summaries in English, Hindi, Hinglish or the video's own language

## Install

1. On this page, click **Code**, then **Download ZIP**, and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.
4. On the settings page that opens, choose an AI service and click **Save and test**.

## Choose your AI

**No AI or API key is included.** You add your own: either an API key from a service below, or a local AI running on your computer.

| Service | Cost | What you need |
|---|---|---|
| Google Gemini | Free tier available | A key from [Google AI Studio](https://aistudio.google.com) |
| Claude | Paid per use | A key from the [Claude Console](https://platform.claude.com) |
| Ollama | Free, runs on your computer | [Ollama](https://ollama.com) with a downloaded model |
| Other | Depends on the service | Any service or app that uses the OpenAI format, such as OpenAI, OpenRouter or LM Studio |

Ollama blocks browser extensions by default. If that happens, the settings page shows the command that allows this one.

## Privacy

- API keys are stored in your browser, not in this code. Each key is sent only to the service it belongs to.
- Video titles, channel names and transcripts are sent to the AI service you choose. With a model running on your own computer, they stay there.
- On Gemini's free tier, Google may use that content to improve its products.
- Transcripts are requested from YouTube without your cookies.
- There is no other server, tracking or analytics.

## Limits

- It changes only the search page, not the home page or the sidebar.
- Videos without captions can't be summarized.
- Long videos are summarized from excerpts, sooner with local models because they can read less at once.
- Summaries are written by AI from words alone, so they can be wrong or misread the mood.
- Transcripts come from an unofficial YouTube endpoint, which could stop working at any time.

## Credits

Built with the help of Claude. The transcript method was learned from the research in [Youtube-One-Click-Transcript](https://github.com/MohammedRawwa1/Youtube-One-Click-Transcript).

Not affiliated with YouTube or Google.
