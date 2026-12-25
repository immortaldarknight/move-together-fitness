import os
import sys
from sarvamai import SarvamAI

client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])
response = client.chat.completions_v2(
    model="glm5.3",
    messages=[{"role": "user", "content": "Reply with a short greeting."}],
    max_tokens=100,
)
sys.stdout.reconfigure(encoding="utf-8")
print(response.choices[0].message.content)
