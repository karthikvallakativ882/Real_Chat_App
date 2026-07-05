import { useState } from "react";

const Message = ({
  msg,
  currentUser,
  onDeleteMessage,
  onReply // <-- NEW: Added onReply prop
}) => {
  const [showMenu, setShowMenu] = useState(false);
  const [showDeleteOpts, setShowDeleteOpts] = useState(false);

  const isMine =
    String(msg.senderId?._id || msg.senderId) ===
    String(currentUser._id);

  if (msg.deletedFor?.includes(currentUser._id)) {
    return null; 
  }

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    setShowDeleteOpts(true);
  };

  return (
    <div
      className={`flex mb-4 relative ${ 
        isMine ? "justify-end" : "justify-start"
      }`}
    >
      <div
        className={`px-4 py-2 rounded-2xl max-w-[300px] cursor-pointer
        ${
          isMine
            ? "bg-blue-500 text-white rounded-br-none"
            : "bg-gray-300 text-black rounded-bl-none"
        }
        ${msg.isDeletedForEveryone ? "italic opacity-70" : ""}
        `}
        onClick={() => {
          setShowMenu(!showMenu);
          setShowDeleteOpts(false); // Reset delete menu when opening/closing
        }}
      >
        {/* --- Quoted Reply Block --- */}
        {msg.replyTo && !msg.isDeletedForEveryone && (
          <div className="mb-2 p-2 rounded bg-black bg-opacity-20 text-sm border-l-4 border-white opacity-80 flex flex-col">
            <span className="font-bold text-xs">{msg.replyTo.senderId?.username || "User"}</span>
            <span className="truncate">{msg.replyTo.text}</span>
          </div>
        )}
        {/* -------------------------- */}

        <p>{msg.text}</p>
      </div>

      {/* --- ICON MENU DROPDOWN --- */}
      {showMenu && !msg.isDeletedForEveryone && (
        <div className={`absolute top-full mt-1 bg-white border shadow-md rounded-lg p-2 flex items-center gap-3 text-lg z-10 w-max ${isMine ? "right-0" : "left-0"}`}>
          
          {!showDeleteOpts ? (
            <>
              {/* Emojis & Actions */}
              <button className="hover:scale-125 transition-transform" title="React">😀</button>
              
              {/* --- NEW: WhatsApp Style Reply Icon --- */}
              <button 
                className="hover:scale-125 transition-transform grayscale hover:grayscale-0" 
                onClick={() => { setShowMenu(false); onReply(msg); }} 
                title="Reply"
              >
                ↩️
              </button>
              {/* -------------------------------------- */}
              
              <button className="hover:scale-125 transition-transform grayscale hover:grayscale-0" title="Thread">💬</button>
              <button className="hover:scale-125 transition-transform grayscale hover:grayscale-0" title="Edit">✏️</button>
              <button className="hover:scale-125 transition-transform grayscale hover:grayscale-0" onClick={handleDeleteClick} title="Delete">🗑️</button>
            </>
          ) : (
            /* --- Delete Options (Only shows when Trash is clicked) --- */
            <div className="flex flex-col text-sm w-full">
              <button 
                onClick={() => { setShowMenu(false); onDeleteMessage(msg._id, "me"); }} 
                className="px-2 py-1 hover:bg-gray-100 rounded text-left whitespace-nowrap"
              >
                Delete for me
              </button>
              
              {isMine && (
                <button 
                  onClick={() => { setShowMenu(false); onDeleteMessage(msg._id, "everyone"); }} 
                  className="px-2 py-1 hover:bg-gray-100 rounded text-left text-red-500 whitespace-nowrap"
                >
                  Delete for everyone
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Message;