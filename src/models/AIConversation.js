import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
  },
  { timestamps: true }
);

const aiConversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true }
);

export const AIConversation = mongoose.model("AIConversation", aiConversationSchema);
export default AIConversation;
