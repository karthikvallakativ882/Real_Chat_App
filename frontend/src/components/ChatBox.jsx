import { useEffect, useState, useContext, useRef } from "react";
import { socket } from "../socket/socket";
import API from "../api/axios";
import { AuthContext } from "../context/AuthContext";
import Message from "./Message";

const ChatBox = ({ selectedUser }) => {
  const { user } = useContext(AuthContext);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  
  // --- NEW: State for Reply ---
  const [replyingTo, setReplyingTo] = useState(null);
  // ----------------------------

  const scrollRef = useRef();

  const roomId = user && selectedUser
    ? [user._id, selectedUser._id].sort().join("-")
    : "";

  useEffect(() => {
    if (!user) return;
    socket.emit("addUser", {
      userId: user._id,
    });
  }, [user]);

  useEffect(() => {
    if (!roomId) return;

    const getMessages = async () => {
      try {
        const res = await API.get(`/messages/${roomId}`);
        setMessages(res.data);
      } catch (error) {
        console.log(error);
      }
    };

    getMessages();
  }, [roomId]);

  useEffect(() => {
    const receiveMessage = (newMessage) => {
      setMessages((prev) => {
        const exists = prev.find((msg) => msg._id === newMessage._id);
        if (exists) return prev;
        
        return [...prev, newMessage];
      });
    };

    socket.on("receiveMessage", receiveMessage);
    socket.on("messageSent", receiveMessage);

    return () => {
      socket.off("receiveMessage", receiveMessage);
      socket.off("messageSent", receiveMessage);
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages]);

  // --- NEW: Handle deleting messages so it doesn't crash ---
  const handleDeleteMessage = async (messageId, type) => {
    try {
      await API.put(`/messages/${messageId}/delete`, { type });
      setMessages((prev) => 
        prev.map((msg) => {
          if (msg._id === messageId) {
            if (type === "everyone") {
              return { ...msg, isDeletedForEveryone: true, text: "🚫 This message was deleted" };
            } else if (type === "me") {
              return { ...msg, deletedFor: [...(msg.deletedFor || []), user._id] };
            }
          }
          return msg;
        })
      );
    } catch (error) {
      console.log(error);
    }
  };
  // ---------------------------------------------------------

  const handleSend = async () => {
    if (!message.trim()) return;
    if (!selectedUser) return;

    try {
      const messageData = {
        senderId: user._id,
        receiverId: selectedUser._id,
        roomId,
        text: message,
        // --- NEW: Attach reply ID if it exists ---
        replyTo: replyingTo ? replyingTo._id : null,
      };

      const res = await API.post("/messages", messageData);

      setMessages((prev) => [...prev, res.data]);

      socket.emit("sendMessage", res.data);
      setMessage("");
      
      // --- NEW: Clear reply state after sending ---
      setReplyingTo(null);
    } catch (error) {
      console.log(error);
    }
  };

  if (!selectedUser) {
    return (
      <div className="flex-1 flex justify-center items-center bg-gray-100">
        <h1 className="text-2xl text-gray-500">
          Select User To Chat
        </h1>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-gray-100 relative">
      {/* HEADER */}
      <div className="bg-white shadow p-4 flex items-center gap-3 border-b">
        <div className="w-12 h-12 rounded-full bg-blue-500 flex justify-center items-center text-white text-xl font-bold">
          {selectedUser.username[0].toUpperCase()}
        </div>
        <div>
          <h2 className="font-bold text-lg">{selectedUser.username}</h2>
          <p className="text-green-500 text-sm">Chat Active</p>
        </div>
      </div>

      {/* MESSAGES */}
      <div className="flex-1 overflow-y-auto p-4">
        {messages.map((msg) => (
          <Message 
            key={msg._id} 
            msg={msg} 
            currentUser={user} 
            onDeleteMessage={handleDeleteMessage}
            onReply={setReplyingTo} // <-- NEW: Pass down reply handler
          />
        ))}
        <div ref={scrollRef}></div>
      </div>

      {/* --- NEW: Reply Preview Box UI --- */}
      {replyingTo && (
        <div className="bg-gray-200 border-l-4 border-blue-500 p-2 mx-4 rounded-t-lg flex justify-between items-center text-sm shadow">
          <div>
            <p className="font-bold text-blue-600">{replyingTo.senderId?.username || "User"}</p>
            <p className="text-gray-600 truncate max-w-md">{replyingTo.text}</p>
          </div>
          <button 
            onClick={() => setReplyingTo(null)}
            className="text-gray-500 hover:text-black font-bold p-2"
          >
            ✕
          </button>
        </div>
      )}
      {/* --------------------------------- */}

      {/* INPUT */}
      <div className="bg-white p-4 border-t flex gap-3">
        <input
          type="text"
          placeholder="Type message..."
          className="flex-1 border rounded-lg px-4 py-3 outline-none"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleSend();
            }
          }}
        />
        <button
          onClick={handleSend}
          className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-3 rounded-lg"
        >
          Send
        </button>
      </div>
    </div>
  );
};

export default ChatBox;