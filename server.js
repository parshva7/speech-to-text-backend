import express from "express";
import cors from "cors";
import multer from "multer";
import dotenv from "dotenv";
import axios from "axios";
import fs from "fs";
import { createClient } from "@supabase/supabase-js";
import pkg from 'pg';

const {Pool} = pkg;

dotenv.config();
const app = express();

app.use(cors());
app.use(express.json());

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
const db = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT,
  ssl: { rejectUnauthorized: false }
});


const upload = multer({ dest: "uploads/" });

app.post("/upload", upload.single("audio"), async (req, res) => {
  try {
    const audioPath = req.file.path;
    const audioFile = fs.createReadStream(audioPath);

    const response = await axios.post(
      "https://api.deepgram.com/v1/listen",
      audioFile,
      {
        headers: {
          Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
          "Content-Type": req.file.mimetype, // wav/mp3/m4a
        },
      }
    );

    fs.unlinkSync(audioPath);

    const transcript =
      response.data.results.channels[0].alternatives[0].transcript;

    const { data, error } = await supabase.from("transcriptions").insert([
      {
        file_name: req.file.originalname,
        transcript,
        created_at: new Date(),
      },
    ]);

    if (error) {
      console.error("Supabase insert error:", error.message);
      return res.json({
        message: "Transcription successful, but failed to save",
        transcript,
        saved: false,
        supabase_error: error.message,
      });
    }

    res.json({
      message: "Transcription successful",
      transcript,
      saved: true,
      supabase_data: data,
    });
  } catch (error) {
    console.error(error.response?.data || error.message);
    res.status(500).json({ error: "Transcription failed" });
  }
});

app.get("/transcriptions", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("transcriptions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching transcriptions:", error.message);
      return res.status(400).json({ error: error.message });
    }

    res.json(data);
  } catch (err) {
    console.error("Server error:", err.message);
    res.status(500).json({ error: "Failed to fetch transcriptions" });
  }
});

app.listen(8999, () => console.log("Server running on port 8999"));
