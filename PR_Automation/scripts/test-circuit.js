import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

async function testCircuit() {
  try {
    const response = await axios.post(
      process.env.CIRCUIT_API_ENDPOINT,
      {
        user: JSON.stringify({
          appkey: process.env.CIRCUIT_APP_KEY
        }),
        messages: [
          {
            role: "user",
            content: "Say Hello from Circuit script test"
          }
        ],
        temperature: 0.3
      },
      {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "api-key": process.env.CIRCUIT_API_KEY
        }
      }
    );

    console.log("Circuit Response:");
    console.log(response.data.choices[0].message.content);

  } catch (error) {
    console.error(" Error:");
    console.error(error.response?.data || error.message);
  }
}

testCircuit();
