import { useEffect, useState } from "react";

export default function BackendStatus() {
  const [message, setMessage] = useState("Checking backend…");

  useEffect(() => {
    async function checkBackend() {
      try {
        const response = await fetch("/api/health");
        if (!response.ok) throw new Error("Request failed");

        const data = await response.json();
        setMessage(data.status === "ok" ? "Backend connected" : "Unexpected response");
      } catch {
        setMessage("Could not connect to the backend");
      }
    }

    checkBackend();
  }, []);

  return <p role="status">{message}</p>;
}