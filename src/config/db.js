import mongoose from "mongoose";

const DEFAULT_URI = "mongodb://localhost:27017/fitai";

export async function connectDB() {
  const uri = process.env.MONGODB_URI || DEFAULT_URI;
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
  console.log(`[db] connected -> ${uri}`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
