const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: { origin: "*" }
});

// রুম ডাটা স্টোর
const rooms = new Map(); // roomId -> { players: [], board: null, turn: 'X', gameActive: true }

io.on('connection', (socket) => {
    console.log('New client:', socket.id);

    // রুম তৈরি
    socket.on('create_room', ({ roomId }) => {
        if (rooms.has(roomId)) {
            socket.emit('room_error', 'রুম ইতিমধ্যে exists');
            return;
        }
        rooms.set(roomId, {
            players: [socket.id],
            board: Array(9).fill(null),
            turn: 'X',
            gameActive: true,
            symbols: { [socket.id]: 'X' }
        });
        socket.join(roomId);
        socket.emit('room_joined', { roomId, symbol: 'X' });
        console.log(`Room ${roomId} created by ${socket.id}`);
    });

    // রুম জয়েন
    socket.on('join_room', ({ roomId }) => {
        const room = rooms.get(roomId);
        if (!room) {
            socket.emit('room_error', 'রুম নেই');
            return;
        }
        if (room.players.length >= 2) {
            socket.emit('room_error', 'রুম ফুল');
            return;
        }
        room.players.push(socket.id);
        room.symbols[socket.id] = 'O';
        socket.join(roomId);
        socket.emit('room_joined', { roomId, symbol: 'O' });
        // অন্য প্লেয়ারকে জানান
        socket.to(roomId).emit('opponent_joined');
        console.log(`${socket.id} joined room ${roomId}`);
    });

    // মুভ করা
    socket.on('make_move', ({ roomId, index, player }) => {
        const room = rooms.get(roomId);
        if (!room) return;
        if (!room.gameActive) return;
        if (room.turn !== player) return;
        if (room.board[index] !== null) return;
        
        room.board[index] = player;
        io.to(roomId).emit('move_made', { index, player });
        
        // চেক উইনার
        const winner = checkWinner(room.board);
        if (winner) {
            room.gameActive = false;
            io.to(roomId).emit('game_over', { winner });
        } else if (room.board.every(cell => cell !== null)) {
            room.gameActive = false;
            io.to(roomId).emit('game_over', { winner: 'tie' });
        } else {
            room.turn = (room.turn === 'X') ? 'O' : 'X';
        }
    });

    // রিসেট রিকোয়েস্ট
    socket.on('request_reset', ({ roomId }) => {
        const room = rooms.get(roomId);
        if (room) {
            room.board = Array(9).fill(null);
            room.gameActive = true;
            room.turn = 'X';
            io.to(roomId).emit('reset_game');
        }
    });

    socket.on('disconnect', () => {
        console.log('Disconnected:', socket.id);
        for (let [roomId, room] of rooms.entries()) {
            if (room.players.includes(socket.id)) {
                io.to(roomId).emit('opponent_left');
                rooms.delete(roomId);
                break;
            }
        }
    });
});

function checkWinner(board) {
    const wins = [
        [0,1,2], [3,4,5], [6,7,8],
        [0,3,6], [1,4,7], [2,5,8],
        [0,4,8], [2,4,6]
    ];
    for (let w of wins) {
        if (board[w[0]] && board[w[0]] === board[w[1]] && board[w[0]] === board[w[2]]) {
            return board[w[0]];
        }
    }
    return null;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));