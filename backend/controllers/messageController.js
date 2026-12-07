import { MessageModel } from "../models/MessageModel.js";

// SAVE NEW MESSAGE OR THREAD REPLY
export const saveMessage = async (req, res) => {
  try {
    const { receiverId, channelId, parentMessageId, text, fileUrl } = req.body;

    const message = await MessageModel.create({
      senderId: req.user, // From protect middleware
      receiverId: receiverId || null,
      channelId: channelId || null,
      parentMessageId: parentMessageId || null, // If present, it's a thread reply
      text,
      fileUrl: fileUrl || "",
    });

    // Populate sender info before sending back to frontend
    await message.populate("senderId", "username profilePic");
    
    res.status(201).json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// EDIT EXISTING MESSAGE
export const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { text } = req.body;

    const updatedMessage = await MessageModel.findByIdAndUpdate(
      messageId,
      { text, isEdited: true },
      { new: true }
    ).populate("senderId", "username");

    res.status(200).json(updatedMessage);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// TOGGLE EMOJI REACTION
export const toggleReaction = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const userId = req.user;

    const message = await MessageModel.findById(messageId);
    if (!message) return res.status(404).json({ message: "Message not found" });

    // Check if this emoji already exists on the message
    const reactionIndex = message.reactions.findIndex(r => r.emoji === emoji);

    if (reactionIndex > -1) {
      // Emoji exists. Did THIS user already click it?
      const userIndex = message.reactions[reactionIndex].users.indexOf(userId);
      if (userIndex > -1) {
        // User already reacted -> Remove their reaction
        message.reactions[reactionIndex].users.splice(userIndex, 1);
        // If no users are left for this emoji, remove the emoji entirely
        if (message.reactions[reactionIndex].users.length === 0) {
          message.reactions.splice(reactionIndex, 1);
        }
      } else {
        // User hasn't reacted yet -> Add their ID
        message.reactions[reactionIndex].users.push(userId);
      }
    } else {
      // Brand new emoji for this message
      message.reactions.push({ emoji, users: [userId] });
    }

    await message.save();
    await message.populate("senderId", "username profilePic");

    res.status(200).json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};



//  UPDATE GET MESSAGES to filter out "deleted for me"
export const getMessages = async (req, res) => {
  try {
    const { destinationId } = req.params; 
    const { isThread, isChannel } = req.query; 

    // Base query hides messages where the current user is in the deletedFor array
    let query = { deletedFor: { $ne: req.user } };

    if (isThread === "true") {
      query.parentMessageId = destinationId;
    } else if (isChannel === "true") {
      query.parentMessageId = null;
      query.channelId = destinationId;
    } else {
      query.parentMessageId = null;
      query.channelId = null;
      query.$or = [
        { senderId: req.user, receiverId: destinationId },
        { senderId: destinationId, receiverId: req.user }
      ];
    }

    const messages = await MessageModel.find(query)
      .populate("senderId", "username profilePic")
      .sort({ createdAt: 1 });

    res.status(200).json(messages);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

//  NEW: DELETE MESSAGE (Me / Everyone)
export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { type } = req.body; // Expects "me" or "everyone"
    const userId = req.user;

    const message = await MessageModel.findById(messageId);
    if (!message) return res.status(404).json({ message: "Message not found" });

    if (type === "everyone") {
      // Only the sender can delete for everyone
      if (String(message.senderId) !== String(userId)) {
        return res.status(403).json({ message: "Unauthorized to delete for everyone" });
      }
      message.isDeletedForEveryone = true;
      message.text = "🚫 This message was deleted"; 
      message.fileUrl = ""; // Scrub the file link for privacy
    } else if (type === "me") {
      // Add user ID to the deletedFor array
      if (!message.deletedFor.includes(userId)) {
        message.deletedFor.push(userId);
      }
    }

    await message.save();
    await message.populate("senderId", "username profilePic");

    res.status(200).json(message);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

//  NEW: CLEAR ENTIRE CHAT
export const clearChat = async (req, res) => {
  try {
    const { destinationId } = req.params;
    const { isChannel } = req.query;
    const userId = req.user;

    let filter = {};
    if (isChannel === "true") {
      filter = { channelId: destinationId };
    } else {
      filter = {
        $or: [
          { senderId: userId, receiverId: destinationId },
          { senderId: destinationId, receiverId: userId }
        ]
      };
    }

    // Add current user to 'deletedFor' on all matched messages
    await MessageModel.updateMany(
      filter,
      { $addToSet: { deletedFor: userId } }
    );

    res.status(200).json({ message: "Chat cleared successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// NEW: SEARCH MESSAGES
export const searchMessages = async (req, res) => {
  try {
    const { destinationId } = req.params;
    const { query } = req.query; 
    const userId = req.user;

    if (!query) return res.status(400).json({ message: "Search query is required" });

    // Find messages in the chat room that match the search query (case-insensitive)
    const messages = await MessageModel.find({
      $or: [
        { senderId: userId, receiverId: destinationId },
        { senderId: destinationId, receiverId: userId }
      ],
      text: { $regex: query, $options: "i" },
      deletedFor: { $ne: userId } // Ensure we don't return messages the user deleted
    }).populate("senderId", "username profilePic")
      .sort({ createdAt: 1 });

    res.status(200).json(messages);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};