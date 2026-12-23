import os
import requests

HACKROUTER_BASE_URL = "https://api.hackrouter.ai/v1"
DEFAULT_MODEL = "deepseek-v4.1-flash"


def generate_text(prompt):
    api_key = os.environ.get("HACKROUTER_KEY")
    if not api_key:
        raise RuntimeError("HACKROUTER_KEY environment variable is not set")

    response = requests.post(
        f"{HACKROUTER_BASE_URL}/chat/completions",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": os.environ.get("AI_MODEL", DEFAULT_MODEL),
            "messages": [{"role": "user", "content": prompt}],
        },
        timeout=90,
    )
    response.raise_for_status()
    result = response.json()
    return result["choices"][0]["message"]["content"]
