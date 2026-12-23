import os
from openai import OpenAI

DEFAULT_MODEL = "deepseek-v4.1-flash"


def generate_text(prompt):
    api_key = os.environ.get("HACKROUTER_KEY")
    if not api_key:
        raise RuntimeError("HACKROUTER_KEY environment variable is not set")

    client = OpenAI(
        base_url="https://api.hackrouter.ai/v1",
        api_key=api_key,
    )

    response = client.chat.completions.create(
        model=os.getenv("HACKROUTER_MODEL", DEFAULT_MODEL),
        messages=[{"role": "user", "content": prompt}],
    )
    return response.choices[0].message.content
