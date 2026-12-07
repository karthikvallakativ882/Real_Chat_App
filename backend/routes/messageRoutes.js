import express from "express";
import { 
  saveMessage, 
  getMessages, 
  editMessage, 
  toggleReaction, 
  deleteMessage, 
  clearChat, 
  searchMessages // <-- Added this
} from "../controllers/messageController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, saveMessage);
router.get("/:destinationId", protect, getMessages);
router.get("/search/:destinationId", protect, searchMessages); // <-- NEW ROUTE
router.put("/:messageId", protect, editMessage);
router.put("/:messageId/react", protect, toggleReaction);
router.put("/:messageId/delete", protect, deleteMessage);
router.delete("/clear/:destinationId", protect, clearChat);

export default router;