import { useEffect, useState, useContext, useRef } from "react";
import { socket } from "../socket/socket";
import API from "../api/axios";
import { AuthContext } from "../context/AuthContext";
import { useNavigate } from "react-router-dom"; 
import CreateChannelModal from "../components/CreateChannelModal";
import SettingsModal from "../components/SettingsModal";
import { Menu, X, Settings, LogOut } from "lucide-react";

const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "👀", "🚀"];

const Workspace = () => {
  const { user, setUser } = useContext(AuthContext); 
  const navigate = useNavigate(); 
  
  const scrollRef = useRef();
  const threadScrollRef = useRef();
  
  // --- NEW LOGIC ADDED: Refs for the Typing Timeout ---
  const typingTimeoutRef = useRef(null);
  // ----------------------------------------------------

  const [channels, setChannels] = useState([]);
  const [users, setUsers] = useState([]); 
  const [activeDestination, setActiveDestination] = useState(null); 
  const [messages, setMessages] = useState([]);
  const [activeThread, setActiveThread] = useState(null); 
  const [threadMessages, setThreadMessages] = useState([]);
  const [editingMessage, setEditingMessage] = useState(null); 
  const [uploading, setUploading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showPickerFor, setShowPickerFor] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState(null);

  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({}); 

  // --- NEW LOGIC ADDED: State to manage UI typing indicators ---
  const [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState("");
  // -------------------------------------------------------------

  const activeDestRef = useRef(activeDestination);
  const activeThreadRef = useRef(activeThread);

  useEffect(() => { activeDestRef.current = activeDestination; }, [activeDestination]);
  useEffect(() => { activeThreadRef.current = activeThread; }, [activeThread]);

  useEffect(() => {
    if (!showPickerFor) return;
    const handleClickOutside = (e) => {
      if (!e.target.closest("[data-emoji-picker]")) {
        setShowPickerFor(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showPickerFor]);

  const handleLogout = () => {
    if (window.confirm("Are you sure you want to log out?")) {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      setUser(null);
      if (socket.connected) socket.disconnect();
      navigate("/login");
    }
  };

  const formatLastSeen = (dateString) => {
    if (!dateString) return "recently";
    const date = new Date(dateString);
    const now = new Date();
    const isToday = date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const isYesterday = date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth() && date.getFullYear() === yesterday.getFullYear();
    const timeString = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

    if (isToday) return `today at ${timeString}`;
    if (isYesterday) return `yesterday at ${timeString}`;
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeString}`;
  };

  const bubbleToTop = (id, isChannel) => {
    if (isChannel) {
      setChannels(prev => {
        const idx = prev.findIndex(c => c._id === id);
        if (idx <= 0) return prev; 
        const item = prev[idx];
        const newArr = [...prev];
        newArr.splice(idx, 1);
        return [item, ...newArr];
      });
    } else {
      setUsers(prev => {
        const idx = prev.findIndex(u => u._id === id);
        if (idx <= 0) return prev; 
        const item = prev[idx];
        const newArr = [...prev];
        newArr.splice(idx, 1);
        return [item, ...newArr];
      });
    }
  };

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [channelsRes, usersRes] = await Promise.all([
          API.get("/channels"),
          API.get("/users")
        ]);
        setChannels(channelsRes.data);
        setUsers(usersRes.data.filter(u => u._id !== user._id));
      } catch (error) {
        console.error("Failed to fetch initial data", error);
      }
    };
    if (user?._id) fetchInitialData();
  }, [user?._id]);

  useEffect(() => {
    if (channels.length > 0) {
      channels.forEach(channel => {
        socket.emit("joinRoom", channel._id);
      });
    }
  }, [channels]);

  useEffect(() => {
    if (!activeDestination) return;
    setUnreadCounts(prev => ({ ...prev, [activeDestination._id]: 0 }));
    
    // Clear typing indicators when switching chats
    setIsTyping(false);
    setTypingUser("");

    if (activeDestination.isChannel) {
      socket.emit("joinRoom", activeDestination._id);
    }

    const fetchHistory = async () => {
      try {
        const isChannel = activeDestination.isChannel ? "true" : "false";
        const res = await API.get(`/messages/${activeDestination._id}?isChannel=${isChannel}`);
        setMessages(res.data);
      } catch (error) {
        console.error("Failed to fetch messages", error);
      }
    };
    fetchHistory();
  }, [activeDestination]);

  useEffect(() => {
    if (!user) return;

    if (!socket.connected) socket.connect(); 

    const joinRooms = () => {
      socket.emit("setup", user);
      channels.forEach(c => socket.emit("joinRoom", c._id));
    };
    
    if (socket.connected) joinRooms();
    socket.on("connect", joinRooms);

    socket.on("getOnlineUsers", (userIds) => setOnlineUserIds(userIds));

    // --- NEW LOGIC ADDED: Listening for Typing Events from others ---
    socket.on("typing", (data) => {
      const currentDest = activeDestRef.current;
      if (!currentDest) return;
      
      const isForCurrentChannel = currentDest.isChannel && data.channelId === currentDest._id;
      const isForCurrentDM = !currentDest.isChannel && data.senderId === currentDest._id;
      
      if (isForCurrentChannel || isForCurrentDM) {
        setIsTyping(true);
        setTypingUser(data.senderName);
      }
    });

    socket.on("stopTyping", (data) => {
      const currentDest = activeDestRef.current;
      if (!currentDest) return;
      
      const isForCurrentChannel = currentDest.isChannel && data.channelId === currentDest._id;
      const isForCurrentDM = !currentDest.isChannel && data.senderId === currentDest._id;
      
      if (isForCurrentChannel || isForCurrentDM) {
        setIsTyping(false);
        setTypingUser("");
      }
    });
    // ----------------------------------------------------------------

    const handleReceive = (newMsg) => {
      const currentDest = activeDestRef.current;
      const currentThread = activeThreadRef.current;

      const incomingSenderId = newMsg.senderId?._id || newMsg.senderId;
      const incomingReceiverId = newMsg.receiverId?._id || newMsg.receiverId;
      const incomingChannelId = newMsg.channelId?._id || newMsg.channelId;

      if (incomingChannelId) bubbleToTop(incomingChannelId, true);
      else if (incomingSenderId !== user._id) bubbleToTop(incomingSenderId, false);

      if (newMsg.parentMessageId) {
        if (currentThread && newMsg.parentMessageId === currentThread._id) {
          setThreadMessages((prev) => [...prev, newMsg]);
        }
        return;
      }

      const isForCurrentChannel = currentDest?.isChannel && incomingChannelId === currentDest._id;
      const isForCurrentDM = !currentDest?.isChannel && (incomingSenderId === currentDest?._id || incomingReceiverId === currentDest?._id);
      const isFromMe = incomingSenderId === user._id;

      if (isForCurrentChannel || (isForCurrentDM && !isFromMe) || isFromMe) {
        setMessages((prev) => [...prev, newMsg]);
        // Also stop their typing indicator immediately if they send a message
        if (!isFromMe) {
           setIsTyping(false);
           setTypingUser("");
        }
      } else {
        const idToIncrement = incomingChannelId || incomingSenderId;
        setUnreadCounts(prev => ({
          ...prev,
          [idToIncrement]: (prev[idToIncrement] || 0) + 1
        }));
      }
    };

    const handleUpdate = (updatedMsg) => {
      setMessages((prev) => prev.map(msg => msg._id === updatedMsg._id ? updatedMsg : msg));
      setThreadMessages((prev) => prev.map(msg => msg._id === updatedMsg._id ? updatedMsg : msg));
      if (activeThreadRef.current && activeThreadRef.current._id === updatedMsg._id) setActiveThread(updatedMsg);
    };

    const handleDeleted = (deletedMsg) => {
      setMessages((prev) => prev.map(msg => msg._id === deletedMsg._id ? deletedMsg : msg));
      setThreadMessages((prev) => prev.map(msg => msg._id === deletedMsg._id ? deletedMsg : msg));
    };

    socket.on("receiveMessage", handleReceive);
    socket.on("messageUpdated", handleUpdate);
    socket.on("messageReacted", handleUpdate);
    socket.on("messageDeleted", handleDeleted); 

    return () => {
      socket.off("connect", joinRooms);
      socket.off("getOnlineUsers");
      socket.off("typing");
      socket.off("stopTyping");
      socket.off("receiveMessage", handleReceive);
      socket.off("messageUpdated", handleUpdate);
      socket.off("messageReacted", handleUpdate);
      socket.off("messageDeleted", handleDeleted); 
    };
  }, [user, channels]); 

  useEffect(() => { scrollRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { threadScrollRef.current?.scrollIntoView({ behavior: "smooth" }); }, [threadMessages]);

  const handleSubmit = async (text, fileUrl = "") => {
    if (!text.trim() && !fileUrl) return;

    // Immediately tell everyone we stopped typing
    socket.emit("stopTyping", {
      channelId: activeDestination?.isChannel ? activeDestination._id : null,
      receiverId: !activeDestination?.isChannel ? activeDestination._id : null
    });

    try {
      if (editingMessage) {
        const res = await API.put(`/messages/${editingMessage._id}`, { text });
        socket.emit("editMessage", res.data);
        setMessages((prev) => prev.map(msg => msg._id === res.data._id ? res.data : msg));
        setEditingMessage(null);
        return;
      }

      const payload = {
        text, fileUrl,
        channelId: activeDestination?.isChannel ? activeDestination._id : null,
        receiverId: !activeDestination?.isChannel ? activeDestination._id : null,
        parentMessageId: activeThread ? activeThread._id : null,
      };

      const res = await API.post("/messages", payload);
      
      if (activeThread) setThreadMessages((prev) => [...prev, res.data]);
      else setMessages((prev) => [...prev, res.data]);
      
      socket.emit("sendMessage", res.data);

      if (activeDestination?.isChannel) bubbleToTop(activeDestination._id, true);
      else bubbleToTop(activeDestination._id, false);
    } catch (error) {
      console.error("Message transmission failed", error);
    }
  };

  const handleReaction = async (messageId, emoji) => {
    try {
      const res = await API.put(`/messages/${messageId}/react`, { emoji });
      setMessages((prev) => prev.map(msg => msg._id === res.data._id ? res.data : msg));
      setThreadMessages((prev) => prev.map(msg => msg._id === res.data._id ? res.data : msg));
      if (activeThread?._id === res.data._id) setActiveThread(res.data);
      socket.emit("addReaction", res.data);
      setShowPickerFor(null);
    } catch (error) { console.error("Reaction failed", error); }
  };

  const handleDeleteMessage = async (msgId, type) => {
    try {
      const res = await API.put(`/messages/${msgId}/delete`, { type });
      setMessages(prev => prev.map(m => m._id === msgId ? res.data : m));
      setThreadMessages(prev => prev.map(m => m._id === msgId ? res.data : m));
      if (type === "everyone") socket.emit("deleteMessage", res.data);
    } catch (error) { console.error("Failed to delete message", error); }
  };

  const handleClearChat = async () => {
    if (!activeDestination || !window.confirm("Are you sure you want to clear this chat for yourself?")) return;
    try {
      const isChannel = activeDestination.isChannel ? "true" : "false";
      await API.delete(`/messages/clear/${activeDestination._id}?isChannel=${isChannel}`);
      setMessages([]); 
    } catch (error) { console.error("Failed to clear chat", error); }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "defb65ant";
    const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "chatapp";
    const data = new FormData();
    data.append("file", file); data.append("upload_preset", uploadPreset); data.append("cloud_name", cloudName);          
    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body: data });
      const cloudData = await res.json();
      if (cloudData.secure_url) handleSubmit("Sent an attachment 📎", cloudData.secure_url);
      else alert("Cloudinary connection rejected.");
    } catch (error) { console.error(error); } finally { setUploading(false); }
  };

  const getDownloadUrl = (url) => url ? url.replace("/upload/", "/upload/fl_attachment/") : "";

  const handleChannelCreated = (newChannel) => {
    setChannels((prev) => [newChannel, ...prev]); 
    setActiveDestination({ ...newChannel, isChannel: true });
    socket.emit("setup", user);
    socket.emit("joinRoom", newChannel._id); 
    setIsSidebarOpen(false); 
  };

  const MessageBubble = ({ msg, isThreadView = false }) => {
    const isMe = (typeof msg.senderId === 'object' ? msg.senderId._id : msg.senderId) === user._id;
    if (msg.deletedFor?.includes(user._id)) return null;

    return (
      <div className={`flex flex-col max-w-[85%] md:max-w-[70%] group ${isMe && !isThreadView ? "self-end items-end" : "self-start items-start"} relative`}>
        <div className="flex items-center gap-2 mb-1 px-1">
          <span className="text-xs font-bold text-gray-600">{isMe ? "You" : (msg.senderId?.username || "User")}</span>
          <span className="text-[9px] text-gray-400">{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div className={`p-3 rounded-2xl text-sm shadow-xs relative ${isMe && !isThreadView ? "bg-[#1164A3] text-white rounded-tr-none" : "bg-white text-gray-800 border border-gray-200 rounded-tl-none"}`}>
          <p className={`whitespace-pre-wrap break-words ${msg.isDeletedForEveryone ? "italic opacity-80" : ""}`}>{msg.text}</p>
          {msg.fileUrl && !msg.isDeletedForEveryone && ( 
            <div className="mt-2 rounded-lg overflow-hidden border bg-gray-100 p-1 flex flex-col gap-1 max-w-[240px]">
              <img src={msg.fileUrl} alt="attachment" className="w-full h-auto max-h-32 object-cover rounded" />
              <a href={getDownloadUrl(msg.fileUrl)} download className="bg-white text-[#1164A3] hover:bg-gray-50 text-[11px] font-bold py-1 px-2 rounded border text-center block shadow-2xs transition">📥 Download</a>
            </div>
          )}
        </div>
        {msg.reactions && msg.reactions.length > 0 && !msg.isDeletedForEveryone && ( 
          <div className={`flex flex-wrap gap-1 mt-1 ${isMe && !isThreadView ? "justify-end" : "justify-start"}`}>
            {msg.reactions.map(r => {
              const hasReacted = r.users.includes(user._id);
              return (
                <button key={r.emoji} onClick={() => handleReaction(msg._id, r.emoji)} className={`text-[11px] px-1.5 py-0.5 rounded-full border flex items-center gap-1 transition ${hasReacted ? 'bg-blue-100 border-blue-300' : 'bg-white border-gray-300 hover:bg-gray-100'}`}>
                  <span>{r.emoji}</span><span className={hasReacted ? 'text-blue-700 font-bold' : 'text-gray-600'}>{r.users.length}</span>
                </button>
              )
            })}
          </div>
        )}
        {!msg.isDeletedForEveryone && ( 
          <div
            data-emoji-picker
            className={`absolute z-20 w-max transition ${
              showPickerFor === msg._id
                ? "opacity-100 pointer-events-auto"
                : "opacity-100 md:opacity-0 md:group-hover:opacity-100 pointer-events-auto md:pointer-events-none md:group-hover:pointer-events-auto"
            } ${
              isThreadView
                ? "right-0 -top-3"
                : isMe
                ? "right-0 -bottom-8 md:bottom-auto md:top-5 md:right-full md:left-auto md:pr-2"
                : "left-0 -bottom-8 md:bottom-auto md:top-5 md:left-full md:right-auto md:pl-2"
            }`}
          >
            <div className="flex items-center gap-2 text-[11px] font-semibold bg-white border shadow-sm rounded-lg px-2 py-1 w-max">
              <div className="relative">
                <button onClick={() => setShowPickerFor(showPickerFor === msg._id ? null : msg._id)} className="hover:bg-gray-100 p-1 rounded">😀</button>
                {showPickerFor === msg._id && (
                  <div className={`absolute top-full pt-1 ${isMe && !isThreadView ? "right-0" : "left-0"} z-50 w-max`}>
                    <div className="bg-white border shadow-xl rounded-lg p-2 flex gap-1">
                      {EMOJIS.map(e => <button key={e} onClick={() => handleReaction(msg._id, e)} className="hover:bg-gray-100 text-lg p-1 rounded transition hover:scale-125">{e}</button>)}
                    </div>
                  </div>
                )}
              </div>
              {!isThreadView && <button onClick={async () => { setActiveThread(msg); try { const res = await API.get(`/messages/${msg._id}?isThread=true`); setThreadMessages(res.data); } catch (err) { console.error(err); } }} className="hover:bg-gray-100 p-1 rounded">💬</button>}
              {isMe && <button onClick={() => setEditingMessage(msg)} className="hover:bg-gray-100 p-1 rounded">✏️</button>}
              <button onClick={() => setMessageToDelete(msg)} className="hover:bg-gray-100 p-1 rounded text-red-500" title="Delete Message">🗑️</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-screen bg-gray-50 text-gray-800 font-sans overflow-hidden relative">
      {isSidebarOpen && <div className="fixed inset-0 bg-black/50 z-30 md:hidden" onClick={() => setIsSidebarOpen(false)} />}

      <div className={`w-64 bg-[#3F0E40] text-white flex flex-col shadow-lg z-40 absolute h-full transition-transform duration-300 md:relative md:translate-x-0 ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="p-4 font-bold text-xl border-b border-white/10 flex justify-between items-center">
          <div className="flex items-center gap-3">
             <span>Workspace</span>
             <button onClick={() => setIsSettingsOpen(true)} className="text-gray-300 hover:text-white transition"><Settings size={18} /></button>
          </div>
          <button className="md:hidden text-gray-300 hover:text-white" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 select-none">
          <div className="flex justify-between items-center mb-3 mt-2 text-gray-300">
            <h3 className="font-semibold text-xs uppercase tracking-wider">Channels</h3>
            <button onClick={() => setIsModalOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2 py-1 rounded shadow-sm">+ Create</button>
          </div>
          <div className="mb-6 border-b border-white/10 pb-4 flex flex-col gap-1">
            {channels.map(c => (
              <div key={c._id} onClick={() => { setActiveDestination({ ...c, isChannel: true }); setActiveThread(null); setIsSidebarOpen(false); }} className={`cursor-pointer px-3 py-2 rounded-md transition font-medium text-sm flex items-center gap-1 ${activeDestination?.isChannel && activeDestination?._id === c._id ? "bg-[#1164A3] text-white shadow" : "hover:bg-white/10 text-gray-300"}`}>
                <span className="text-gray-400 flex-1"># {c.name}</span>
                {unreadCounts[c._id] > 0 && <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{unreadCounts[c._id]}</span>}
              </div>
            ))}
          </div>

          <div className="mb-3 text-gray-300"><h3 className="font-semibold text-xs uppercase tracking-wider">Direct Messages</h3></div>
          <div className="flex flex-col gap-1">
            {users.map(u => {
              const isUserOnline = onlineUserIds.includes(u._id);
              return (
                <div key={u._id} onClick={() => { setActiveDestination({ ...u, isChannel: false }); setActiveThread(null); setIsSidebarOpen(false); }} className={`cursor-pointer px-3 py-2 rounded-md transition flex items-center gap-2 text-sm ${!activeDestination?.isChannel && activeDestination?._id === u._id ? "bg-[#1164A3] text-white shadow" : "hover:bg-white/10 text-gray-300"}`}>
                  <div className="relative">
                    {u.profilePic ? ( <img src={u.profilePic} alt={u.username} className="w-5 h-5 rounded-full object-cover shadow-sm" /> ) : ( <div className="w-5 h-5 rounded-full bg-blue-500 flex justify-center items-center text-[10px] font-bold text-white shadow-sm">{u.username[0].toUpperCase()}</div> )}
                    {isUserOnline && <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 border-2 border-[#3F0E40] rounded-full"></span>}
                  </div>
                  <span className="flex-1 truncate">{u.username}</span>
                  {unreadCounts[u._id] > 0 && <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{unreadCounts[u._id]}</span>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-white/10">
          <button onClick={handleLogout} className="flex items-center gap-3 w-full text-gray-300 hover:text-white hover:bg-white/10 p-2 rounded-lg transition font-medium text-sm">
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col bg-white relative z-10 w-full overflow-hidden">
        <div className="p-4 border-b shadow-sm flex justify-between items-center bg-white z-10">
          <div className="flex items-center gap-3">
            <button className="md:hidden text-gray-600 hover:text-gray-900" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            {activeDestination ? (
              <>
                {activeDestination.isChannel ? (
                  <div className="w-10 h-10 rounded bg-gray-100 flex justify-center items-center text-gray-500 text-xl font-bold shadow-sm">#</div>
                ) : activeDestination.profilePic ? (
                  <img src={activeDestination.profilePic} alt={activeDestination.username} className="w-10 h-10 rounded object-cover shadow-sm" />
                ) : (
                  <div className="w-10 h-10 rounded bg-blue-500 flex justify-center items-center text-lg text-white font-bold shadow-sm">{activeDestination.username[0].toUpperCase()}</div>
                )}
                <div className="flex flex-col">
                  <span className="font-bold text-lg truncate max-w-[150px] md:max-w-none">{activeDestination.name || activeDestination.username}</span>
                  {!activeDestination.isChannel && (
                    <span className="text-xs text-gray-500">
                      {onlineUserIds.includes(activeDestination._id) 
                        ? <span className="text-green-500 font-medium">🟢 Online</span> 
                        : `last seen ${formatLastSeen(activeDestination.lastSeen)}`
                      }
                    </span>
                  )}
                </div>
              </>
            ) : <span className="text-gray-400 font-normal">Select a conversation</span>}
          </div>
          
          {activeDestination && <button onClick={handleClearChat} className="text-xs text-red-500 hover:bg-red-50 px-2 md:px-3 py-1.5 rounded border border-red-200 transition font-medium whitespace-nowrap">🧹 <span className="hidden md:inline">Clear Chat</span></button>}
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-8 md:gap-6 bg-gray-50 pb-24 md:pb-20">
          {messages.map(msg => <MessageBubble key={msg._id} msg={msg} />)}
          <div ref={scrollRef}></div>
        </div>

        <div className="p-3 md:p-4 border-t bg-white flex flex-col gap-2 z-10 relative shadow-[0_-4px_10px_rgba(0,0,0,0.02)]">
          {editingMessage && <div className="text-xs text-amber-700 flex justify-between bg-amber-50 p-2 rounded border border-amber-200 items-center"><span>Modifying entry...</span><button onClick={() => setEditingMessage(null)} className="font-bold hover:underline">Cancel</button></div>}
          
          {/* --- NEW LOGIC ADDED: Animated Typing Indicator UI --- */}
          {isTyping && (
            <div className="absolute -top-7 left-4 text-xs text-blue-500 font-medium flex items-center gap-2 bg-white/90 backdrop-blur-sm px-3 py-1 rounded-t-lg shadow-sm border border-b-0 border-gray-200">
              <span className="flex gap-1">
                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"></span>
                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></span>
                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
              </span>
              {typingUser} is typing...
            </div>
          )}
          {/* --------------------------------------------------- */}

          <div className="flex items-center gap-2">
            <label className="cursor-pointer bg-gray-100 border border-gray-300 hover:bg-gray-200 text-gray-600 p-2 md:p-3 rounded-xl flex justify-center items-center transition shadow-sm active:scale-95">
              <span className="text-lg leading-none">📎</span>
              <input type="file" onChange={handleFileUpload} className="hidden" accept="image/*" disabled={!activeDestination || uploading} />
            </label>
            <div className="flex-1 border border-gray-300 rounded-xl bg-white shadow-sm focus-within:ring-2 focus-within:ring-blue-500 overflow-hidden flex items-center">
              
              {/* --- NEW LOGIC ADDED: onChange Handler to emit typing event --- */}
              <input 
                type="text" 
                placeholder={uploading ? "Uploading..." : !activeDestination ? "Select conversation" : `Message ${activeDestination?.name ? '#' + activeDestination.name : activeDestination?.username}`} 
                disabled={!activeDestination || uploading} 
                onChange={(e) => {
                  if (!activeDestination) return;
                  socket.emit("typing", {
                    senderId: user._id,
                    senderName: user.username,
                    channelId: activeDestination.isChannel ? activeDestination._id : null,
                    receiverId: !activeDestination.isChannel ? activeDestination._id : null
                  });
                  if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
                  typingTimeoutRef.current = setTimeout(() => {
                    socket.emit("stopTyping", {
                      senderId: user._id,
                      channelId: activeDestination.isChannel ? activeDestination._id : null,
                      receiverId: !activeDestination.isChannel ? activeDestination._id : null
                    });
                  }, 2000);
                }}
                onKeyDown={(e) => { 
                  if(e.key === "Enter" && !e.shiftKey) { 
                    e.preventDefault(); 
                    handleSubmit(e.target.value); 
                    e.target.value=""; 
                  } 
                }} 
                className="w-full p-2 md:p-3 text-sm outline-none disabled:bg-gray-100 text-gray-800" 
              />
              {/* ------------------------------------------------------------ */}
            </div>
          </div>
        </div>
      </div>

      {activeThread && (
        <div className="fixed right-0 h-full w-full sm:w-80 bg-gray-50 shadow-2xl flex flex-col border-l z-50 md:relative md:z-30 transition-all duration-300">
          <div className="p-4 border-b font-bold flex justify-between items-center bg-white shadow-sm z-10"><span className="text-sm font-bold">Thread</span><button onClick={() => setActiveThread(null)} className="text-gray-400 hover:text-gray-700 text-sm p-2">✖</button></div>
          <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-4"><div className="pb-3 border-b border-gray-200"><MessageBubble msg={activeThread} isThreadView={true} /></div>{threadMessages.map(reply => <MessageBubble key={reply._id} msg={reply} isThreadView={true} />)}<div ref={threadScrollRef}></div></div>
          <div className="p-4 border-t bg-white z-10 shadow-[0_-4px_10px_rgba(0,0,0,0.02)]"><input type="text" placeholder="Reply..." onKeyDown={(e) => { if (e.key === "Enter" && e.target.value.trim()) { handleSubmit(e.target.value); e.target.value = ""; } }} className="w-full p-2 text-sm border rounded-lg outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500 shadow-sm" /></div>
        </div>
      )}
      
      <CreateChannelModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onChannelCreated={handleChannelCreated} />
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

      {messageToDelete && (
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-4 w-full max-w-xs shadow-2xl flex flex-col gap-2 animate-in zoom-in duration-200">
            <h3 className="font-bold text-gray-800 mb-2 px-2">Delete Message?</h3>
            
            {(typeof messageToDelete.senderId === 'object' ? messageToDelete.senderId._id : messageToDelete.senderId) === user._id && (
              <button onClick={() => { handleDeleteMessage(messageToDelete._id, "everyone"); setMessageToDelete(null); }} className="w-full text-left px-3 py-2.5 text-red-600 hover:bg-gray-100 font-medium rounded-lg transition">Delete for everyone</button>
            )}
            
            <button onClick={() => { handleDeleteMessage(messageToDelete._id, "me"); setMessageToDelete(null); }} className="w-full text-left px-3 py-2.5 text-red-600 hover:bg-gray-100 font-medium rounded-lg transition">Delete for me</button>
            <div className="border-t my-1"></div>
            <button onClick={() => setMessageToDelete(null)} className="w-full text-left px-3 py-2.5 text-gray-700 hover:bg-gray-100 font-medium rounded-lg transition">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Workspace;