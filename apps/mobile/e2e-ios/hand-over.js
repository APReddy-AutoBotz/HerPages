// Runs inside Maestro: gives the words it read on the screen to the journey, as a person would read them from paper.
http.get("http://127.0.0.1:4193/keep?words=" + encodeURIComponent(WORDS));
